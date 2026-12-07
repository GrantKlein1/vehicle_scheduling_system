import WebFont from "webfontloader";

/** OC Academic Edition — Inter (see ui-style-system.mdc) */
export async function loadFonts() {
  WebFont.load({
    google: { families: ["Inter:400,700&display=swap"] },
  });
}
