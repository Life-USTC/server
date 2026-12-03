import { describe, expect, it } from "vitest";
import {
  annotatePublicationImages,
  publicationPoster,
} from "@/features/publications/lib/publication-image-metadata";

const image = {
  id: "hash",
  url: "/api/publications/images/hash",
  altText: 'A "quoted" image',
  title: "Image title",
  caption: '<script>alert("x")</script>',
};
describe("publication image annotations", () => {
  it("preserves the rendered HTML when there is nothing to annotate", () => {
    const html = "<p><img src='/api/publications/images/hash'></p>";
    expect(
      annotatePublicationImages(html, [
        { ...image, altText: null, title: null, caption: null },
      ]),
    ).toBe(html);
    const text = "<p>Fish &amp; chips</p>";
    expect(annotatePublicationImages(text, [image])).toBe(text);
  });
  it("adds escaped text captions and accessible image metadata", () => {
    const html = annotatePublicationImages(
      '<p><img src="/api/publications/images/hash" alt="old"></p>',
      [image],
    );
    expect(html).toContain("<figure>");
    expect(html).toContain('title="Image title"');
    expect(html).toContain('alt="A &#x22;quoted&#x22; image"');
    expect(html).toContain("<figcaption>&#x3C;script>");
    expect(html).not.toContain("<script>");
  });
  it("keeps inline images in their paragraph and leaves unregistered sources alone", () => {
    const html = annotatePublicationImages(
      '<p>Text <img src="/api/publications/images/hash"></p><p><img src="/other"></p>',
      [image],
    );
    expect(html).not.toContain("<figure>");
    expect(html).toContain('<img src="/other">');
  });
});

it("does not duplicate a caption already preserved in the article Markdown", () => {
  const html = annotatePublicationImages(
    '<p><img src="/api/publications/images/hash"></p><p>Existing <em>caption</em></p>',
    [{ ...image, caption: "Existing caption" }],
  );
  expect(html).not.toContain("<figcaption>");
  expect(html).toContain("Existing <em>caption</em>");
});

it("promotes only a standalone opening image and preserves later illustrations", () => {
  const photo = '<p><img src="/api/publications/images/hash"></p>';
  const article = "<p>Body</p>";
  expect(publicationPoster(photo + article, [])).toEqual({
    cover: image.url,
    renderedBodyHtml: article,
  });
  expect(publicationPoster(article + photo, [])).toEqual({
    cover: image.url,
    renderedBodyHtml: article + photo,
  });
  expect(publicationPoster(article, [])).toEqual({
    cover: null,
    renderedBodyHtml: article,
  });
});
