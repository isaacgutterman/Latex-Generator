function applyEdit(text, start, end, inserted) {
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error("cursor must be an integer");
  }
  if (start < 0 || end < start || end > text.length) {
    throw new Error("cursor is outside the file");
  }
  const next = text.slice(0, start) + inserted + text.slice(end);
  return { text: next, cursor: start + inserted.length };
}

function createHistory() {
  const undo = [];
  const redo = [];
  return {
    push(state) {
      undo.push(state);
      redo.length = 0;
    },
    undo(current) {
      if (undo.length === 0) {
        return null;
      }
      redo.push(current);
      return undo.pop();
    },
    redo(current) {
      if (redo.length === 0) {
        return null;
      }
      undo.push(current);
      return redo.pop();
    },
    clear() {
      undo.length = 0;
      redo.length = 0;
    },
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { applyEdit, createHistory };
}
