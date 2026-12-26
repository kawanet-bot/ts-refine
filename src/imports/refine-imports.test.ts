import {strict as assert} from "node:assert"
import {describe, it} from "node:test"
import {initInMemoryProject, initTestProject} from "../test-utils/init-test-project.ts"
import {samplePath} from "../test-utils/sample-files.ts"
import {refineImports} from "./refine-imports.ts"

const SAMPLE_TSCONFIG = samplePath("basic/tsconfig.json")
const INDEX = samplePath("basic/src/index.ts")

const log = {write: (): void => undefined}

describe("refineImports", () => {
    it("sorts imports and drops unused ones", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("dep.ts", "export const used = 1\nexport const unused = 2\n")
        const sf = project.createSourceFile("a.ts", "import {unused, used} from './dep.ts'\nconst x = used\n")
        await refineImports({project, log, dryRun: true, paths: []})

        // Assertion only checks the dropped name and surviving import;
        // brace-spacing is not pinned here.
        const text = sf.getFullText()
        assert.match(text, /import \{ ?used ?\}/)
        assert.equal(/unused/.test(text), false)
    })

    it("organizes imports but does not reformat the surrounding text", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("dep.ts", "export const a = 1\nexport const b = 2\n")
        const sf = project.createSourceFile("a.ts", "import {b, a} from './dep.ts'\nconst   x = a+b\n")
        await refineImports({project, log, dryRun: true, paths: []})
        const text = sf.getFullText()

        // imports are sorted...
        assert.match(text, /a, b/)

        // ...but formatText never runs: the body keeps its odd spacing and no `;`.
        assert.match(text, /const {3}x = a\+b\n/)
    })

    it("organizes each file in its own surveyed style", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("dep.ts", "export const a = 1\nexport const b = 2\n")

        // x.ts already uses spaced braces, y.ts tight — each is surveyed alone, so
        // organizing keeps that file's own brace style.
        const x = project.createSourceFile("x.ts", "import { b, a } from './dep.ts'\nconst   _ = a+b\n")
        const y = project.createSourceFile("y.ts", "import {b, a} from './dep.ts'\nconst   _ = a+b\n")
        await refineImports({project, log, dryRun: true, paths: []})

        // imports sorted in each file's own brace style...
        assert.match(x.getFullText(), /import \{ a, b \}/)
        assert.match(y.getFullText(), /import \{a, b\}/)

        // ...and the odd body spacing survives in both (no reformat).
        assert.match(x.getFullText(), /const {3}_ = a\+b\n/)
        assert.match(y.getFullText(), /const {3}_ = a\+b\n/)
    })

    it("follows the project's brace spacing where the file shows none", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("a.ts", "export const a = {x: 1}\n")
        const sf = project.createSourceFile("b.ts", 'export {\n    y, x} from "m"\n')
        await refineImports({project, log, dryRun: true, paths: []})
        assert.equal(sf.getFullText(), 'export {x, y} from "m"\n')
    })

    it("follows the project's semicolons where the file is evenly split", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("a.ts", "export const a = {x: 1}\n")
        const sf = project.createSourceFile("b.ts", 'export {y} from "y";\nexport {x} from "x"\n')
        await refineImports({project, log, dryRun: true, paths: []})
        assert.equal(sf.getFullText(), 'export {x} from "x"\nexport {y} from "y"\n')
    })

    it("reads the project's style even when `paths` narrows the files", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("/a.ts", "export const a = {x: 1}\n")
        const sf = project.createSourceFile("/b.ts", 'export {\n    y, x} from "m"\n')
        await refineImports({project, log, dryRun: true, paths: ["/b.ts"]})
        assert.equal(sf.getFullText(), 'export {x, y} from "m"\n')
    })

    it("reasserts a dropped trailing comma on a multi-line local export, leaving the body alone", async () => {
        const project = initInMemoryProject()

        // A sole, multi-line, local `export {}` (no `from`) with a trailing
        // comma: organizeImports rebuilds the specifier list and drops it, but
        // the per-file survey sees the comma so the self-pass reasserts it. The
        // body array (also multi-line, no comma) must stay untouched.
        const sf = project.createSourceFile("a.ts", "const a = 1\nconst b = 2\nexport {\n    b,\n    a,\n}\nconst arr = [\n    a,\n    b\n]\n")
        await refineImports({project, log, dryRun: true, paths: []})
        const text = sf.getFullText()

        // organizeImports squishes the export elements onto one line (a known,
        // out-of-scope layout quirk); what matters is the trailing comma is back.
        assert.match(text, /export \{\n {4}a, b,\n\}/, "export trailing comma restored after sort")
        assert.match(text, /const arr = \[\n {4}a,\n {4}b\n\]/, "body array left untouched (imports-only scope)")
    })

    it("dryRun does not call fs.writeFile (in-memory project would error on real-fs writes)", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("dep.ts", "export const used = 1\nexport const unused = 2\n")
        const sf = project.createSourceFile("a.ts", "import {unused, used} from './dep.ts'\nconst x = used\n")
        await refineImports({project, log, dryRun: true, paths: []})

        // No throw → no real-fs write attempt; in-memory FS would have surfaced it.
        assert.equal(/unused/.test(sf.getFullText()), false)
    })

    it("returns the touched files, and an empty list when nothing changes", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("dep.ts", "export const used = 1\nexport const unused = 2\n")
        const sf = project.createSourceFile("a.ts", "import {unused, used} from './dep.ts'\nconst x = used\n")
        const changed = await refineImports({project, log, dryRun: true, paths: []})
        assert.deepEqual(changed.touched, [sf.getFilePath()])

        // The same pass over the now-organized in-memory state changes nothing.
        const again = await refineImports({project, log, dryRun: true, paths: []})
        assert.deepEqual(again.touched, [])
    })
})

describe("refineImports inside `declare module`", () => {
    it("leaves a re-export that follows the conventions alone", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("a.d.ts", 'declare module "a" {\n    export {x} from "b"\n}\n')
        project.createSourceFile("b.d.ts", 'declare module "b" {\n    export {default} from "c"\n}\n')
        project.createSourceFile("c.d.ts", 'declare module "c" {\n    export * from "d"\n}\n')
        const {touched} = await refineImports({project, log, dryRun: true, paths: []})
        assert.deepEqual(touched, [])
    })

    it("sorts imports in the tight style of the file", async () => {
        const project = initInMemoryProject()
        const sf = project.createSourceFile("a.d.ts", 'declare module "a" {\n    import {z} from "z"\n    import {y} from "y"\n    export const v: typeof z & typeof y\n}\n')
        await refineImports({project, log, dryRun: true, paths: []})
        assert.equal(sf.getFullText(), 'declare module "a" {\n    import {y} from "y"\n    import {z} from "z"\n    export const v: typeof z & typeof y\n}\n')
    })

    it("sorts exports in the spaced style of the file", async () => {
        const project = initInMemoryProject()
        const sf = project.createSourceFile("a.d.ts", 'declare module "a" {\n    export { z } from "z";\n    export { y } from "y";\n}\n')
        await refineImports({project, log, dryRun: true, paths: []})
        assert.equal(sf.getFullText(), 'declare module "a" {\n    export { y } from "y";\n    export { z } from "z";\n}\n')
    })

    it("keeps a multi-line list and its trailing comma", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("a.d.ts", 'declare module "a" {\n    export {\n        x,\n        y,\n    } from "b"\n}\n')
        const {touched} = await refineImports({project, log, dryRun: true, paths: []})
        assert.deepEqual(touched, [])
    })

    it("adds no `;` before a line comment", async () => {
        const project = initInMemoryProject()
        project.createSourceFile("a.d.ts", 'declare module "a" {\n    export {x} from "b" // c\n}\n')
        const {touched} = await refineImports({project, log, dryRun: true, paths: []})
        assert.deepEqual(touched, [])
    })
})

describe("refineImports (dry-run, sample/basic)", () => {
    it("alphabetises imports in-memory without touching disk", async () => {
        const project = initTestProject(SAMPLE_TSCONFIG)

        // Confirm the fixture starts with imports in non-canonical order so that
        // organizeImports actually has something to do.
        const before = project.getSourceFile(INDEX)!.getFullText()
        assert.ok(before.indexOf("./used.js") < before.indexOf("./partial.js"), "fixture should start with ./used.js before ./partial.js")

        await refineImports({project, log, dryRun: true, paths: []})

        const after = project.getSourceFile(INDEX)!.getFullText()
        const pPos = after.indexOf("./partial.js")
        const uPos = after.indexOf("./used.js")
        assert.ok(pPos !== -1 && uPos !== -1, "both imports must be preserved")
        assert.ok(pPos < uPos, "after organize, ./partial.js must precede ./used.js")
    })

    it("keeps the file's own brace style (tight `{A}` here, surveyed per file)", async () => {
        const project = initTestProject(SAMPLE_TSCONFIG)
        await refineImports({project, log, dryRun: true, paths: []})

        const text = project.getSourceFile(INDEX)!.getFullText()

        // index.ts uses tight braces, so the per-file survey keeps them tight.
        assert.ok(/import\s*\{usedConst/.test(text), `expected {A} style; got: ${text}`)
    })
})
