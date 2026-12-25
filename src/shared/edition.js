// Which copy of the extension this is: RB.PUBLIC is true in the public one. Both copies run the same code.
// Loaded first everywhere: the pages' scripts, the pop-up, the agree screen and the background.

var RB = globalThis.RB || (globalThis.RB = {});
RB.PUBLIC = true;
