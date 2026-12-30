import assert from "node:assert/strict";
import test from "node:test";

import {
  compareAppVersions,
  findBestUpdateRelease,
  findNewestRelease,
} from "./update-discovery.js";

test("ordena versões RC numericamente", () => {
  assert.equal(compareAppVersions("1.0.0-rc.6", "1.0.0-rc.5"), 1);
  assert.equal(compareAppVersions("1.0.0-rc.10", "1.0.0-rc.9"), 1);
  assert.equal(compareAppVersions("1.0.0", "1.0.0-rc.10"), 1);
});

test("seleciona a prerelease mais recente que possui beta.yml", () => {
  const release = findNewestRelease([
    { tag_name: "v1.0.0-rc.5", draft: false, prerelease: true, assets: [{ name: "beta.yml" }] },
    { tag_name: "v1.0.0-rc.8", draft: true, prerelease: true, assets: [{ name: "beta.yml" }] },
    { tag_name: "v1.0.0-rc.7", draft: false, prerelease: true, assets: [{ name: "installer.exe" }] },
    { tag_name: "v1.0.0-rc.6", draft: false, prerelease: true, assets: [{ name: "beta.yml" }] },
  ], true, "beta.yml");

  assert.equal(release?.tag_name, "v1.0.0-rc.6");
});


test("promove RC para uma versão estável superior", () => {
  const result = findBestUpdateRelease([
    { tag_name: "v1.0.0-rc.21", draft: false, prerelease: true, assets: [{ name: "beta.yml" }] },
    { tag_name: "v2.0.0", draft: false, prerelease: false, assets: [{ name: "latest.yml" }] },
  ], "1.0.0-rc.20");

  assert.equal(result?.release.tag_name, "v2.0.0");
  assert.equal(result?.manifestName, "latest.yml");
  assert.equal(result?.channel, "latest");
});

test("instalação estável ignora prereleases", () => {
  const result = findBestUpdateRelease([
    { tag_name: "v2.1.0-rc.1", draft: false, prerelease: true, assets: [{ name: "beta.yml" }] },
    { tag_name: "v2.0.1", draft: false, prerelease: false, assets: [{ name: "latest.yml" }] },
  ], "2.0.0");

  assert.equal(result?.release.tag_name, "v2.0.1");
  assert.equal(result?.channel, "latest");
});

test("a rc.17 só recebe a rc.18 publicada com o manifesto beta", () => {
  const installed = "2.1.0-rc.17";
  const current = { tag_name: "v" + installed, draft: false, prerelease: true, assets: [{ name: "beta.yml" }] };
  const next = { ...current, tag_name: "v2.1.0-rc.18" };

  assert.equal(findBestUpdateRelease([current], installed), null);
  assert.equal(findBestUpdateRelease([current, { ...next, draft: true }], installed), null);
  assert.equal(findBestUpdateRelease([current, { ...next, assets: [] }], installed), null);
  assert.deepEqual(findBestUpdateRelease([current, next], installed), {
    release: next,
    manifestName: "beta.yml",
    channel: "beta",
  });
  assert.equal(findBestUpdateRelease([current, next], "2.1.0-rc.18"), null);
});

test("a instalação rc.18 descobre a rc.19 pelo canal beta apenas após a publicação", () => {
  const next = { tag_name: "v2.1.0-rc.19", draft: false, prerelease: true,
    assets: [{ name: "beta.yml" }, { name: "TechLead-Hub-Setup-2.1.0-rc.19.exe" }] };
  const current = "2.1.0-rc.18";
  assert.equal(findBestUpdateRelease([{ ...next, draft: true }], current), null);
  assert.equal(findBestUpdateRelease([{ ...next, assets: next.assets.slice(1) }], current), null);
  assert.deepEqual(findBestUpdateRelease([next], current), { release: next, manifestName: "beta.yml", channel: "beta" });
  assert.equal(findBestUpdateRelease([next], "2.1.0-rc.19"), null);
  assert.equal(findBestUpdateRelease([next], "2.1.0"), null);
});
