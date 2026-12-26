// The import-organizing bundle the write paths share. type-only marker
// settling, organizeImports, and the semicolon cleanup below always run as a
// set, so callers invoke this instead of organizeImports directly.

import {getTrailingCommentRanges, SemicolonPreference, SyntaxKind} from "typescript"
import type {FormatCodeSettings, SourceFile} from "../bridge/bridge.ts"
import {applyTrailingComma} from "../format/apply-trailing-comma.ts"
import type {ImportsStyle} from "./format-settings.ts"
import {importStatements} from "./import-statements.ts"
import {applyTypeOnlyFixes} from "./type-only-fixes.ts"

export function applyOrganizeImports(sf: SourceFile, style: ImportsStyle): void {
    const {settings, trailingComma} = style

    // Settle type-only markers first so the sort can tell type specifiers
    // apart; on a project without verbatimModuleSyntax/isolatedModules it is a
    // no-op.
    applyTypeOnlyFixes(sf, settings)
    sf.organizeImports(settings)
    stripCommentDeferredSemicolons(sf, settings)

    // organizeImports drops a trailing comma when it rebuilds a local `export
    // {}` specifier list, and the LS can't set one anyway. Reassert the surveyed
    // style on the import/export specifiers only, as a self-pass.
    applyTrailingComma(sf, trailingComma, {importsOnly: true})
}

// organizeImports' printer commits a deferred `;` when a token trails a
// declaration on the same line, even under semicolons:Remove. Drop that
// artifact when only comments follow; same-line code may still need the `;`.
function stripCommentDeferredSemicolons(sf: SourceFile, settings: FormatCodeSettings): void {
    if (settings.semicolons !== SemicolonPreference.Remove) return
    for (const stmt of importStatements(sf).map((node) => sf.wrap(node))) {
        const semicolon = stmt.getLastChild()
        if (!semicolon || semicolon.getKind() !== SyntaxKind.SemicolonToken) continue
        const text = sf.getFullText()
        const lastComment = getTrailingCommentRanges(text, semicolon.getEnd())?.at(-1)
        if (lastComment && /^[ \t]*(\r?\n|$)/.test(text.slice(lastComment.end))) semicolon.replaceWithText("")
    }
}
