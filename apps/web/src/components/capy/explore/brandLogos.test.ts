import { describe, expect, it } from "vite-plus/test";

import { BRAND_LOGOS, glyphColorOn } from "./brandLogos";
import { MCP_CATALOG } from "./mcpCatalog";

describe("BRAND_LOGOS", () => {
  it("gives every catalog entry either a mark or a letter-tile colour, never both", () => {
    const tiles = MCP_CATALOG.map((entry) => ({
      name: entry.name,
      logo: BRAND_LOGOS[entry.name] !== undefined,
      letter: entry.color !== undefined,
    }));
    expect(tiles.filter((tile) => tile.logo === tile.letter)).toEqual([]);
    expect(tiles.filter((tile) => tile.letter).map((tile) => tile.name)).toEqual([
      "playwright",
      "context7",
    ]);
  });

  it("has no marks for servers the catalog dropped", () => {
    const names = new Set(MCP_CATALOG.map((entry) => entry.name));
    expect(Object.keys(BRAND_LOGOS).filter((name) => !names.has(name))).toEqual([]);
  });

  it("puts dark glyphs only on light tiles", () => {
    expect(glyphColorOn("#F38020")).toBe("#FFFFFF");
    expect(glyphColorOn("#000000")).toBe("#FFFFFF");
    expect(glyphColorOn("#3FCF8E")).toBe("#000000");
    expect(glyphColorOn("#FFD21E")).toBe("#000000");
  });
});
