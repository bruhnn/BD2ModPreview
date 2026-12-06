// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join, relative, sep } from "node:path"

const pkg = JSON.parse(readFileSync("package.json", "utf8"))
const dist = "dist"
const output = join("artifacts", "preview", pkg.version)

function listFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? listFiles(path) : [path]
  })
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex")
}

const files = Object.fromEntries(
  listFiles(dist)
    .map(path => [relative(dist, path).split(sep).join("/"), sha256(path)])
    .sort(([a], [b]) => a.localeCompare(b)),
)

rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })

const zip = join(output, "preview.zip")
execFileSync("zip", ["-q", "-r", "-X", join("..", zip), "."], { cwd: dist })

const manifest = {
  version: pkg.version,
  channel: pkg.version.includes("-") ? "early" : "stable",
  min_manager_version: pkg.minManagerVersion,
  zip_sha256: sha256(zip),
  files,
}
writeFileSync(join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n")

console.log(`Packaged ${pkg.version} (${manifest.channel}): ${Object.keys(files).length} files -> ${output}`)
