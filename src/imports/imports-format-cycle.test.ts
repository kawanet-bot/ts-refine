// `imports` and `format` should settle on the same text in either order.

import {strict as assert} from "node:assert"
import {describe, it} from "node:test"
import type {Project} from "../bridge/bridge.ts"
import {reportToFormatStyle} from "../common/format-style.ts"
import {refineFormat} from "../format/refine-format.ts"
import {refineReport} from "../report/refine-report.ts"
import {initInMemoryProject} from "../test-utils/init-test-project.ts"
import {refineImports} from "./refine-imports.ts"

const log = {write: (): void => undefined}

const runImports = (project: Project) => refineImports({project, log, dryRun: true})

const runFormat = async (project: Project) => {
    const style = reportToFormatStyle(await refineReport({project, log}))
    return refineFormat({project, log, dryRun: true, style})
}

function newProject(): Project {
    const project = initInMemoryProject()
    project.createSourceFile("/a.ts", "export const a = {x: 1}\n")
    project.createSourceFile("/b.ts", 'import {a} from "./a.ts"\n\nexport const b = {a}\n')
    project.createSourceFile("/c.ts", "export const c = {x: 1}\nexport const f = () => {\n    return c\n}\n")
    project.createSourceFile("/ambient.d.ts", 'declare module "m" {\n    export {z} from "z"\n    export {default} from "y"\n}\n')
    project.createSourceFile("/block-comment.ts", 'export {z} from "z" /* z */\nexport {y} from "y" /* y */\n')
    project.createSourceFile("/next-line.ts", 'export {z} from "z"\nexport {y} from "y"\n;[1].map(String)\n')
    project.createSourceFile("/half-wrapped.ts", 'export {z,\n    y} from "m"\n')
    return project
}

describe("imports and format", () => {
    it("settles after imports, then format", async () => {
        const project = newProject()
        await runImports(project)
        await runFormat(project)
        assert.deepEqual((await runImports(project)).touched, [])
        assert.deepEqual((await runFormat(project)).touched, [])
    })

    it("settles after format, then imports", async () => {
        const project = newProject()
        await runFormat(project)
        await runImports(project)
        assert.deepEqual((await runFormat(project)).touched, [])
        assert.deepEqual((await runImports(project)).touched, [])
    })
})
