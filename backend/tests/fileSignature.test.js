const { detectType, verifyUploadedFile } = require("../src/middleware/fileSignature");

const pad = (bytes) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(16)]);
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PDF = pad([...Buffer.from("%PDF-1.7")]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(8)]);

describe("upload content checks (magic bytes)", () => {
  test("detects real formats", () => {
    expect(detectType(JPEG)).toBe("jpeg");
    expect(detectType(PNG)).toBe("png");
    expect(detectType(PDF)).toBe("pdf");
    expect(detectType(WEBP)).toBe("webp");
  });

  test("a renamed HTML/script file is rejected whatever its extension", () => {
    const html = { originalname: "photo.jpg", mimetype: "image/jpeg", buffer: Buffer.from("<html><script>alert(1)</script>") };
    expect(verifyUploadedFile(html, ["jpeg", "png", "webp"])).toBe(false);
  });

  test("a PDF is not accepted where only images are allowed", () => {
    expect(verifyUploadedFile({ buffer: PDF }, ["jpeg", "png", "webp"])).toBe(false);
    expect(verifyUploadedFile({ buffer: PDF }, ["jpeg", "png", "pdf"])).toBe(true);
  });

  test("tiny buffers are rejected, a missing file passes through", () => {
    expect(verifyUploadedFile({ buffer: Buffer.from([0xff]) }, ["jpeg"])).toBe(false);
    expect(verifyUploadedFile(undefined, ["jpeg"])).toBe(true);
  });
});
