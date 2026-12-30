import { basename } from "node:path";
import index from "../../frontend/index.html";

/**
 * The names of the script and the stylesheet of the web app inside this binary, `chunk-8ac2v9ce.js chunk-m0tqjs50.css`.
 * Each carries a hash of its content, so together they name the build. Undefined in development, where nothing is
 * built ahead.
 */
export const BUILD = index.files
	?.filter((file) => file.isEntry && file.loader !== "html")
	.map((file) => basename(file.path))
	.join(" ");
