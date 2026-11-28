const fs = require("fs");
const path = require("path");
const storage = require("../src/config/storage");

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(32)]);

describe("local storage mode (development, no SUPABASE_SECRET_KEY)", () => {
  test("is the default without a secret key", () => {
    expect(storage.mode).toBe("local");
  });

  test("image round trip: save, public URL, delete", async () => {
    const url = await storage.saveImage({ originalname: "x.jpg", mimetype: "image/jpeg", buffer: JPEG }, { baseUrl: "http://api.test" });
    expect(url).toMatch(/^http:\/\/api\.test\/uploads\/img_\d+_[0-9a-f]+\.jpg$/);
    const file = path.join(storage.UPLOADS_DIR, url.split("/").pop());
    expect(fs.existsSync(file)).toBe(true);
    await storage.deleteImageByUrl(url);
    expect(fs.existsSync(file)).toBe(false);
  });

  test("document round trip stays inside the private folder", async () => {
    const stored = await storage.saveDocument({ originalname: "id.pdf", mimetype: "application/pdf", buffer: PDF });
    expect(stored.storagePath).toMatch(/^private_uploads\/documents\/doc_/);
    const content = await storage.readDocument(stored);
    expect(content.equals(PDF)).toBe(true);
    await storage.deleteDocument(stored);
    expect(await storage.readDocument(stored)).toBeNull();
  });

  test("a tampered storage_path cannot read files outside private_uploads", async () => {
    expect(await storage.readDocument({ storagePath: "../package.json" })).toBeNull();
    expect(await storage.readDocument({ storagePath: "src/app.js" })).toBeNull();
    expect(await storage.readDocument({ filename: "../../package.json" })).toBeNull();
  });

  test("odd extensions are not trusted", async () => {
    const url = await storage.saveImage({ originalname: "evil.jpg.html<script>", mimetype: "image/jpeg", buffer: JPEG }, { baseUrl: "" });
    expect(url).toMatch(/\.jpg$/);
    await storage.deleteImageByUrl(url);
  });
});
