import {strict as assert} from "node:assert"
import {describe, it} from "node:test"
import {initInMemoryProject} from "../common/init-project.ts"
import {importStatements} from "./import-statements.ts"

function texts(text: string): string[] {
    const sf = initInMemoryProject().createSourceFile("a.ts", text)
    return importStatements(sf).map((node) => node.getText())
}

describe("importStatements", () => {
    it("collects top-level imports and exports", () => {
        assert.deepEqual(texts('import {a} from "a"\nexport {b} from "b"\nexport const c = a\n'), ['import {a} from "a"', 'export {b} from "b"'])
    })

    it("collects those inside `declare module`", () => {
        assert.deepEqual(texts('declare module "m" {\n    import {a} from "a"\n    export {a}\n}\n'), ['import {a} from "a"', "export {a}"])
    })

    it("collects those inside `declare global`", () => {
        assert.deepEqual(texts('export {}\ndeclare global {\n    export {a} from "a"\n}\n'), ["export {}", 'export {a} from "a"'])
    })

    it("skips a namespace and a body-less module", () => {
        assert.deepEqual(texts('namespace NS {\n    const a = 1\n    export {a}\n}\ndeclare module "m"\n'), [])
    })
})
