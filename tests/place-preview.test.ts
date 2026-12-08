import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanPlaceQuery, parsePlacePreview } from "../lib/place-preview";

describe("place preview parser", () => {
  it("picks the geographic place over people, disambiguation pages, or scandals", () => {
    const payload = {
      query: {
        pages: {
          "1": {
            index: 1,
            title: "Pushkar (disambiguation)",
            description: "Topics referred to by the same term",
            extract: "Pushkar may refer to:",
          },
          "2": {
            index: 2,
            title: "Anshumaan Pushkar",
            description: "Indian actor",
            extract: "Anshumaan Pushkar is an Indian actor.",
            thumbnail: { source: "https://upload.wikimedia.org/actor.jpg" },
          },
          "3": {
            index: 3,
            title: "Pushkar",
            description: "City in Rajasthan, India",
            extract: "Pushkar is an ancient temple town (pronounced [ˈpʊʃkər]) on Pushkar Lake.",
            coordinates: [{ lat: 26.49, lon: 74.55 }],
            thumbnail: { source: "https://thumb.wikimedia.org/pushkar.jpg" },
            fullurl: "https://en.wikipedia.org/wiki/Pushkar",
          },
        },
      },
    };

    const parsed = parsePlacePreview(payload, "Pushkar");
    assert.deepEqual(parsed, {
      title: "Pushkar",
      subtitle: "City in Rajasthan, India",
      summary: "Pushkar is an ancient temple town on Pushkar Lake.",
      imageUrl: "https://thumb.wikimedia.org/pushkar.jpg",
      pageUrl: "https://en.wikipedia.org/wiki/Pushkar",
    });
  });

  it("rejects non-https image or page URLs and handles malformed payloads", () => {
    for (const payload of [null, undefined, {}, { query: {} }, { query: { pages: {} } }]) {
      assert.equal(parsePlacePreview(payload, "Jaipur"), null);
    }

    const parsed = parsePlacePreview(
      {
        query: {
          pages: {
            "10": {
              index: 1,
              title: "Jaipur",
              description: "Capital of Rajasthan, India",
              extract: "Jaipur is the capital and largest city of Rajasthan.",
              thumbnail: { source: "http://insecure.example.com/jaipur.jpg" },
              fullurl: "javascript:alert(1)",
            },
          },
        },
      },
      "Jaipur",
    );

    assert.deepEqual(parsed, {
      title: "Jaipur",
      subtitle: "Capital of Rajasthan, India",
      summary: "Jaipur is the capital and largest city of Rajasthan.",
      imageUrl: null,
      pageUrl: null,
    });
  });

  it("normalizes whitespace in stop queries", () => {
    assert.equal(cleanPlaceQuery("  Udaipur,   Rajasthan  "), "Udaipur, Rajasthan");
  });
});

