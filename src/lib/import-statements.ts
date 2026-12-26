// The import/export declarations organizeImports rewrites, so the style survey reads the same ones.

import type {ExportDeclaration, ImportDeclaration, ModuleDeclaration, Statement} from "typescript"
import {isExportDeclaration, isImportDeclaration, isModuleBlock, isModuleDeclaration, isStringLiteral, NodeFlags} from "typescript"
import type {SourceFile} from "../bridge/bridge.ts"

type ImportStatement = ImportDeclaration | ExportDeclaration

// Top-level declarations first, then those directly inside each ambient module.
export function importStatements(sf: SourceFile): ImportStatement[] {
    const {statements} = sf.compilerNode
    const out = statements.filter(isImportStatement)
    for (const stmt of statements) {
        if (!isModuleDeclaration(stmt) || !isAmbientModule(stmt)) continue
        if (stmt.body && isModuleBlock(stmt.body)) out.push(...stmt.body.statements.filter(isImportStatement))
    }
    return out
}

function isImportStatement(stmt: Statement): stmt is ImportStatement {
    return isImportDeclaration(stmt) || isExportDeclaration(stmt)
}

// `declare module "name"` or `declare global`; a plain namespace holds no import.
function isAmbientModule(node: ModuleDeclaration): boolean {
    return isStringLiteral(node.name) || (node.flags & NodeFlags.GlobalAugmentation) !== 0
}
