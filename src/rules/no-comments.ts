import { defineRule } from "@oxlint/plugins";

import type { ESTree, SourceCode } from "@oxlint/plugins";

type Comment = ESTree.Comment;

type Node = ESTree.Node;

type TypeAssertion = ESTree.TSAsExpression | ESTree.TSTypeAssertion;

type JSXExpressionContainer = ESTree.JSXExpressionContainer;

interface Edit {
  start: number;
  end: number;
  text: string;
}

interface Matchers {
  allow: ReadonlyArray<RegExp>;
  safety: RegExp;
  standaloneSafety: RegExp;
}

const DEFAULT_SAFETY_MARKERS = ["SAFETY"] as const;

const directivePatterns = [
  /^(?:eslint|oxlint)-(?:disable|enable)(?:-next-line|-line)?(?:\s|$)/u,
  /^@ts-(?:expect-error|ignore|nocheck|check)(?![\w-])/u,
  /^\/\s*<(?:reference|amd-module|amd-dependency)\s/u,
  /^(?:prettier-ignore|oxfmt-ignore|dprint-ignore(?:-file)?)(?:\s|$)/u,
  /^biome-ignore(?:-all|-start|-end)?(?:\s|$)/u,
  /^(?:istanbul|c8|v8)\s+ignore(?:\s|$)/u,
  /^node:coverage\s+(?:ignore|disable|enable)(?:\s|$)/u,
  /^[#@]__(?:PURE|NO_SIDE_EFFECTS)__$/u,
  /^@vite-ignore$/u,
  /^@vitest-environment\s/u,
  /^@jsx(?:Frag|ImportSource|Runtime)?\s+\S/u,
  /^(?:webpack|turbopack)[A-Z][A-Za-z]*\s*:/u,
  /^gitleaks:allow(?:\s|$)/u,
  /^trufflehog:ignore(?:\s|$)/u,
  /^pragma:\s*allowlist\s+(?:nextline\s+)?secret(?:\s|$)/u,
];

const blockDirectivePatterns = [/^(?:globals?|eslint-env)\s+\S/u];

const licensePattern =
  /@(?:license|preserve)(?![\w-])|SPDX-(?:License-Identifier|FileCopyrightText):/u;

const declarationKinds = new Set([
  "ClassDeclaration",
  "FunctionDeclaration",
  "TSDeclareFunction",
  "TSEnumDeclaration",
  "TSInterfaceDeclaration",
  "TSModuleDeclaration",
  "TSTypeAliasDeclaration",
  "VariableDeclaration",
]);

const scopeBoundaryKinds = new Set(["BlockStatement", "StaticBlock"]);

const declarationFilePattern = /\.d\.[cm]?ts$/u;

const objectLiteralPathKinds = new Set(["ObjectExpression", "Property", "TSSatisfiesExpression"]);

const commentOwnerKinds = new Set([
  "ExpressionStatement",
  "PropertyDefinition",
  "ReturnStatement",
  "ThrowStatement",
  "VariableDeclaration",
]);

function stringList(configured: unknown): Array<string> {
  if (!Array.isArray(configured)) {
    return [];
  }

  return configured.flatMap((item) =>
    typeof item === "string" && item.trim().length > 0 ? [item.trim()] : [],
  );
}

function markerAlternation(markers: ReadonlyArray<string>): string {
  return markers
    .map((marker) => marker.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`))
    .join("|");
}

function buildMatchers(option: unknown): Matchers {
  const isObject = typeof option === "object" && option !== null;
  const allow = isObject && "allow" in option ? stringList(option.allow) : [];
  const markers = isObject && "safetyMarkers" in option ? stringList(option.safetyMarkers) : [];

  const alternation = markerAlternation(markers.length > 0 ? markers : DEFAULT_SAFETY_MARKERS);

  return {
    allow: allow.map((source) => new RegExp(source, "u")),
    safety: new RegExp(String.raw`(?:^|[^\p{L}\p{N}_])(?:${alternation})\s*:\s*\S`, "u"),
    standaloneSafety: new RegExp(String.raw`^(?:${alternation})\s*:\s*\S`, "u"),
  };
}

function commentText(comment: Comment): string {
  if (comment.type !== "Block") {
    return comment.value.trim();
  }

  return comment.value
    .split("\n")
    .map((line) => line.replace(/^\s*\**\s*/u, ""))
    .join("\n")
    .trim();
}

function isJSDoc(comment: Comment): boolean {
  return comment.type === "Block" && comment.value.startsWith("*");
}

function isLicenseHeader(comment: Comment, headerEnd: number): boolean {
  if (comment.end > headerEnd) {
    return false;
  }

  return (
    (comment.type === "Block" && comment.value.startsWith("!")) ||
    licensePattern.test(comment.value)
  );
}

function isConstAssertion(node: TypeAssertion): boolean {
  return (
    node.typeAnnotation.type === "TSTypeReference" &&
    node.typeAnnotation.typeName.type === "Identifier" &&
    node.typeAnnotation.typeName.name === "const"
  );
}

function isPrivateMember(node: Node): boolean {
  if ("accessibility" in node && node.accessibility === "private") {
    return true;
  }

  return "key" in node && node.key.type === "PrivateIdentifier";
}

function boundNames(pattern: Node): Array<string> {
  switch (pattern.type) {
    case "Identifier":
      return [pattern.name];
    case "ObjectPattern":
      return pattern.properties.flatMap((property) =>
        boundNames(property.type === "RestElement" ? property.argument : property.value),
      );
    case "ArrayPattern":
      return pattern.elements.flatMap((element) => (element === null ? [] : boundNames(element)));
    case "AssignmentPattern":
      return boundNames(pattern.left);
    case "RestElement":
      return boundNames(pattern.argument);
    default:
      return [];
  }
}

function declaredNames(node: Node): Array<string> {
  if (node.type === "VariableDeclaration") {
    return node.declarations.flatMap((declarator) => boundNames(declarator.id));
  }

  if (!("id" in node) || node.id === null) {
    return [];
  }

  let id: Node = node.id;

  while (id.type === "TSQualifiedName") {
    id = id.left;
  }

  return id.type === "Identifier" ? [id.name] : [];
}

function localExportNames(statements: ReadonlyArray<Node>): Set<string> {
  const names = new Set<string>();

  for (const statement of statements) {
    if (statement.type === "ExportNamedDeclaration" && statement.source === null) {
      for (const specifier of statement.specifiers) {
        if (specifier.local.type === "Identifier") {
          names.add(specifier.local.name);
        }
      }
    }

    const target =
      statement.type === "ExportDefaultDeclaration"
        ? statement.declaration
        : statement.type === "TSExportAssignment"
          ? statement.expression
          : null;

    const root = target === null ? null : rootIdentifier(target);

    if (root !== null) {
      names.add(root);
    }
  }

  return names;
}

function rootIdentifier(node: Node): string | null {
  let current = node;

  while (current.type === "MemberExpression" || current.type === "TSQualifiedName") {
    current = current.type === "MemberExpression" ? current.object : current.left;
  }

  return current.type === "Identifier" ? current.name : null;
}

function hasExportDeclarations(statements: ReadonlyArray<Node>): boolean {
  return statements.some(
    (statement) =>
      (statement.type === "ExportNamedDeclaration" && statement.declaration === null) ||
      statement.type === "ExportAllDeclaration" ||
      statement.type === "TSExportAssignment" ||
      (statement.type === "ExportDefaultDeclaration" &&
        !declarationKinds.has(statement.declaration.type)),
  );
}

function collectApi(
  statements: ReadonlyArray<Node>,
  visible: boolean,
  ambient: boolean,
  api: Set<Node>,
  declarators: Set<Node>,
): void {
  const listed = localExportNames(statements);
  const exportContext = ambient && !hasExportDeclarations(statements);

  for (const statement of statements) {
    let declaration: Node | null = null;
    let explicit = false;
    let implicit = false;

    if (statement.type === "ExportNamedDeclaration") {
      declaration = statement.declaration;
      explicit = declaration !== null;
    } else if (
      statement.type === "ExportDefaultDeclaration" ||
      statement.type === "TSExportAssignment"
    ) {
      explicit = true;
    } else if (declarationKinds.has(statement.type)) {
      declaration = statement;
      implicit = exportContext || declaredNames(statement).some((name) => listed.has(name));
    }

    const exported = explicit || (visible && implicit);

    if (exported) {
      api.add(statement);
    }

    if (exported && declaration?.type === "VariableDeclaration") {
      const all = explicit || exportContext;

      for (const declarator of declaration.declarations) {
        if (all || boundNames(declarator.id).some((name) => listed.has(name))) {
          declarators.add(declarator);
        }
      }
    }

    if (declaration?.type !== "TSModuleDeclaration" || declaration.body?.type !== "TSModuleBlock") {
      continue;
    }

    const external = declaration.global || declaration.id.type === "Literal";
    collectApi(
      declaration.body.body,
      external || (visible && exported),
      ambient || declaration.declare,
      api,
      declarators,
    );
  }
}

function lastJSDocBefore(sourceCode: SourceCode, node: Node): Comment | undefined {
  return sourceCode.getCommentsBefore(node).findLast(isJSDoc);
}

function isPublicApi(
  member: Node,
  api: ReadonlySet<Node>,
  declarators: ReadonlySet<Node>,
): boolean {
  if (isPrivateMember(member)) {
    return false;
  }

  let previous = member;
  let current = member.parent;

  while (current !== null) {
    if (api.has(current)) {
      return true;
    }

    if (scopeBoundaryKinds.has(current.type) || isPrivateMember(current)) {
      return false;
    }

    if (current.type === "VariableDeclarator" && !declarators.has(current)) {
      return false;
    }

    if (current.type === "TSModuleBlock") {
      return false;
    }

    if (current.type === "ArrowFunctionExpression" && current.body === previous) {
      return false;
    }

    previous = current;
    current = current.parent;
  }

  return false;
}

function isExportedObjectProperty(
  property: Node,
  api: ReadonlySet<Node>,
  declarators: ReadonlySet<Node>,
): boolean {
  let current = property.parent;

  while (current !== null) {
    if (api.has(current)) {
      return true;
    }

    if (current.type === "VariableDeclarator") {
      return declarators.has(current);
    }

    const passesType =
      objectLiteralPathKinds.has(current.type) ||
      (current.type === "TSAsExpression" && isConstAssertion(current));

    if (!passesType) {
      return false;
    }

    current = current.parent;
  }

  return false;
}

function safetyCommentsFor(
  sourceCode: SourceCode,
  assertion: TypeAssertion,
  pattern: RegExp,
): Array<Comment> {
  const found: Array<Comment> = [];

  const collect = (owner: Node) => {
    for (const comment of sourceCode.getCommentsBefore(owner)) {
      if (comment.end <= assertion.start && pattern.test(comment.value)) {
        found.push(comment);
      }
    }
  };

  let current: Node = assertion;

  while (true) {
    collect(current);

    if (commentOwnerKinds.has(current.type)) {
      const exportDeclaration = current.parent;

      if (
        exportDeclaration?.type === "ExportNamedDeclaration" &&
        exportDeclaration.declaration === current
      ) {
        collect(exportDeclaration);
      }

      return found;
    }

    if (current.parent === null || current.parent.type === "Program") {
      return found;
    }

    current = current.parent;
  }
}

function standaloneSafetyComments(
  text: string,
  comments: ReadonlyArray<Comment>,
  pattern: RegExp,
): Set<number> {
  const kept = new Set<number>();
  let previous: Comment | undefined;

  for (const comment of comments) {
    const continues =
      previous !== undefined &&
      kept.has(previous.start) &&
      previous.type === "Line" &&
      comment.type === "Line" &&
      /^[^\S\n\r\u2028\u2029]*(?:\r\n|[\n\r\u2028\u2029])[^\S\n\r\u2028\u2029]*$/u.test(
        text.slice(previous.end, comment.start),
      );

    if (continues || pattern.test(commentText(comment))) {
      kept.add(comment.start);
    }

    previous = comment;
  }

  return kept;
}

const lineBreakPattern = /[\n\r\u2028\u2029]/u;
const blankPattern = /^\s*$/u;
const isLineBreak = (char: string | undefined) => char !== undefined && lineBreakPattern.test(char);

function isInlineSpace(char: string | undefined): boolean {
  return char !== undefined && /\s/u.test(char) && !isLineBreak(char);
}

function nextLineStart(text: string, end: number): number {
  if (text.startsWith("\r\n", end)) {
    return end + 2;
  }

  return Math.min(end + 1, text.length);
}

function renderedJSXText(value: string): string {
  const lines = value.split(/\r\n|[\n\r]/u);

  return lines
    .map((line, index) => {
      const start = index > 0 ? line.replace(/^[ \t]+/u, "") : line;

      return index < lines.length - 1 ? start.replace(/[ \t]+$/u, "") : start;
    })
    .filter((line) => line.length > 0)
    .join(" ");
}

interface Mark {
  start: number;
  end: number;
  text: string;
  render: string | null;
}

function renderChildren(text: string, from: number, to: number, marks: Array<Mark>): string {
  let output = "";
  let pending = "";
  let cursor = from;

  for (const mark of marks.toSorted((a, b) => a.start - b.start)) {
    pending += text.slice(cursor, Math.max(cursor, mark.start)) + mark.text;
    cursor = Math.max(cursor, mark.end);

    if (mark.render === null) {
      continue;
    }

    output += renderedJSXText(pending) + mark.render;
    pending = "";
  }

  return output + renderedJSXText(pending + text.slice(cursor, to));
}

function keepsRenderedText(text: string, parent: Node, planned: ReadonlyMap<Node, Edit>): boolean {
  if (parent.type !== "JSXElement" && parent.type !== "JSXFragment") {
    return true;
  }

  let from = parent.children[0]?.start ?? parent.start;
  let to = parent.children.at(-1)?.end ?? parent.end;

  for (const edit of planned.values()) {
    from = Math.min(from, edit.start);
    to = Math.max(to, edit.end);
  }

  const before: Array<Mark> = [];
  const after: Array<Mark> = [];

  for (const child of parent.children) {
    if (child.type === "JSXText") {
      continue;
    }

    const render = child.type === "JSXExpressionContainer" ? "" : "\u0000";
    const separator = { start: child.start, end: child.end, text: "", render };
    before.push(separator);
    const edit = planned.get(child);
    after.push(edit === undefined ? separator : { ...edit, render: null });
  }

  return renderChildren(text, from, to, before) === renderChildren(text, from, to, after);
}

function removal(text: string, start: number, end: number, jsx: boolean): Edit {
  let from = start;

  while (isInlineSpace(text[from - 1])) {
    from--;
  }

  let to = end;

  while (isInlineSpace(text[to])) {
    to++;
  }

  const blankBefore = from === 0 || isLineBreak(text[from - 1]);
  const blankAfter = to === text.length || isLineBreak(text[to]);

  if (blankBefore && blankAfter) {
    return { start: from, end: nextLineStart(text, to), text: "" };
  }

  if (jsx) {
    return { start, end, text: "" };
  }

  if (blankAfter) {
    return { start: from, end, text: "" };
  }

  if (blankBefore) {
    return { start, end: to, text: "" };
  }

  const separator = lineBreakPattern.test(text.slice(from, end))
    ? "\n"
    : isInlineSpace(text[end])
      ? ""
      : " ";

  return { start: from, end, text: separator };
}

function commentRuns(text: string, reported: ReadonlyArray<Comment>): Array<Array<Comment>> {
  const runs: Array<Array<Comment>> = [];

  for (const comment of reported) {
    const run = runs.at(-1);
    const previous = run?.at(-1);

    if (run !== undefined && previous !== undefined) {
      if (blankPattern.test(text.slice(previous.end, comment.start))) {
        run.push(comment);
        continue;
      }
    }

    runs.push([comment]);
  }

  return runs;
}

function planEdits(
  text: string,
  comments: ReadonlyArray<Comment>,
  reported: ReadonlyArray<Comment>,
  containers: ReadonlyArray<JSXExpressionContainer>,
): Map<Comment, Edit> {
  const reportedSet = new Set(reported);
  const sorted = containers.toSorted((a, b) => a.start - b.start);
  const keepsComment = new Set<JSXExpressionContainer>();
  let index = 0;

  for (const comment of comments) {
    let container = sorted[index];

    while (container !== undefined && container.end <= comment.start) {
      container = sorted[++index];
    }

    if (container !== undefined && container.start < comment.start && !reportedSet.has(comment)) {
      keepsComment.add(container);
    }
  }

  const edits = new Map<Comment, Edit>();
  const byParent = new Map<Node, Map<Node, Edit>>();
  const owners = new Map<Node, Comment>();
  index = 0;

  for (const run of commentRuns(text, reported)) {
    const first = run[0];
    const last = run.at(-1);

    if (first === undefined || last === undefined) {
      continue;
    }

    let candidate = sorted[index];

    while (candidate !== undefined && candidate.end <= first.start) {
      candidate = sorted[++index];
    }

    const container =
      candidate !== undefined && candidate.start < first.start && last.end < candidate.end
        ? candidate
        : undefined;

    if (container !== undefined && !keepsComment.has(container)) {
      const planned = byParent.get(container.parent) ?? new Map<Node, Edit>();
      planned.set(container, removal(text, container.start, container.end, true));
      byParent.set(container.parent, planned);
      owners.set(container, first);
      continue;
    }

    edits.set(first, removal(text, first.start, last.end, false));
  }

  for (const [parent, planned] of byParent) {
    if (!keepsRenderedText(text, parent, planned)) {
      continue;
    }

    for (const [container, edit] of planned) {
      const owner = owners.get(container);

      if (owner !== undefined) {
        edits.set(owner, edit);
      }
    }
  }

  return edits;
}

/** Ban code comments except tool directives, license headers, JSDoc on exported API, and SAFETY comments. */
export const noCommentsRule = defineRule({
  meta: {
    type: "suggestion",
    fixable: "code",
    docs: {
      description:
        "Disallow comments other than tool directives, license headers, JSDoc on exported API, and SAFETY comments.",
    },
    messages: {
      comment:
        "Remove this comment. Names, types, and tests carry intent; the commit message carries the why.",
    },
    schema: [
      {
        type: "object",
        properties: {
          allow: {
            type: "array",
            items: { type: "string", minLength: 1 },
            uniqueItems: true,
          },
          safetyMarkers: {
            type: "array",
            items: { type: "string", minLength: 1 },
            minItems: 1,
            uniqueItems: true,
          },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ allow: [], safetyMarkers: ["SAFETY"] }],
  },
  createOnce(context) {
    const matchersByOption = new Map<string, Matchers>();
    const members: Array<Node> = [];
    const properties: Array<Node> = [];
    const assertions: Array<TypeAssertion> = [];
    const emptyContainers: Array<JSXExpressionContainer> = [];

    const addMember = (node: Node) => {
      members.push(node);
    };

    const addAssertion = (node: TypeAssertion) => {
      if (!isConstAssertion(node)) {
        assertions.push(node);
      }
    };

    return {
      before() {
        members.length = 0;
        properties.length = 0;
        assertions.length = 0;
        emptyContainers.length = 0;
      },
      JSXExpressionContainer(node) {
        if (node.expression.type === "JSXEmptyExpression") {
          emptyContainers.push(node);
        }
      },
      Property(node) {
        properties.push(node);
      },
      AccessorProperty: addMember,
      MethodDefinition: addMember,
      PropertyDefinition: addMember,
      TSAbstractAccessorProperty: addMember,
      TSAbstractMethodDefinition: addMember,
      TSAbstractPropertyDefinition: addMember,
      TSCallSignatureDeclaration: addMember,
      TSConstructSignatureDeclaration: addMember,
      TSEnumMember: addMember,
      TSIndexSignature: addMember,
      TSParameterProperty: addMember,
      TSMethodSignature: addMember,
      TSPropertySignature: addMember,
      TSAsExpression: addAssertion,
      TSTypeAssertion: addAssertion,
      "Program:exit"(program) {
        const { sourceCode } = context;
        const option: unknown = context.options[0];
        const optionKey = JSON.stringify(option ?? null);
        const matchers = matchersByOption.get(optionKey) ?? buildMatchers(option);
        matchersByOption.set(optionKey, matchers);

        const apiNodes = new Set<Node>();
        const exportedDeclarators = new Set<Node>();
        const declarationFile = declarationFilePattern.test(context.filename);
        collectApi(program.body, true, declarationFile, apiNodes, exportedDeclarators);

        const allowed = new Set<number>();

        for (const node of apiNodes) {
          const doc = lastJSDocBefore(sourceCode, node);

          if (doc !== undefined) {
            allowed.add(doc.start);
          }
        }

        for (const member of members) {
          if (!isPublicApi(member, apiNodes, exportedDeclarators)) {
            continue;
          }

          const doc = lastJSDocBefore(sourceCode, member);

          if (doc !== undefined) {
            allowed.add(doc.start);
          }
        }

        for (const property of properties) {
          if (!isExportedObjectProperty(property, apiNodes, exportedDeclarators)) {
            continue;
          }

          const doc = lastJSDocBefore(sourceCode, property);

          if (doc !== undefined) {
            allowed.add(doc.start);
          }
        }

        for (const assertion of assertions) {
          for (const comment of safetyCommentsFor(sourceCode, assertion, matchers.safety)) {
            allowed.add(comment.start);
          }
        }

        const headerEnd = program.body[0]?.start ?? program.end;
        const comments = sourceCode.getAllComments();

        for (const start of standaloneSafetyComments(
          sourceCode.text,
          comments,
          matchers.standaloneSafety,
        )) {
          allowed.add(start);
        }

        const reported = comments.filter((comment) => {
          if (comment.type === "Shebang" || allowed.has(comment.start)) {
            return false;
          }

          if (isLicenseHeader(comment, headerEnd)) {
            return false;
          }

          const text = commentText(comment);

          if (directivePatterns.some((pattern) => pattern.test(text))) {
            return false;
          }

          if (
            comment.type === "Block" &&
            blockDirectivePatterns.some((pattern) => pattern.test(text))
          ) {
            return false;
          }

          return !matchers.allow.some((pattern) => pattern.test(text));
        });

        const edits = planEdits(sourceCode.text, comments, reported, emptyContainers);

        for (const comment of reported) {
          const edit = edits.get(comment);

          if (edit === undefined) {
            context.report({ node: comment, messageId: "comment" });
          } else {
            context.report({
              node: comment,
              messageId: "comment",
              fix: (fixer) => fixer.replaceTextRange([edit.start, edit.end], edit.text),
            });
          }
        }
      },
    };
  },
});
