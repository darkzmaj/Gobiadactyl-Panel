export const dirname = (path: string): string => {
    const index = path.lastIndexOf('/');
    return index <= 0 ? '/' : path.slice(0, index);
};

/** Every folder from the top down to `directory` itself, without the root: "/a/b" gives ["/a", "/a/b"]. */
export const ancestors = (directory: string): string[] =>
    directory
        .split('/')
        .filter(Boolean)
        .map((_, index, parts) => `/${parts.slice(0, index + 1).join('/')}`);

export const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export const join = (directory: string, name: string): string =>
    directory.endsWith('/') ? `${directory}${name}` : `${directory}/${name}`;

/** Files above this size are downloaded instead of edited in the browser. */
export const MAX_EDIT_BYTES = 2 * 1024 * 1024;
