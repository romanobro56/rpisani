// Keeps unsaved blog edits in this browser's localStorage, so closing the tab doesn't lose them.

export type LocalDraft<T> = {
  fields: T;
  /** `updatedAt` of the saved post these edits started from; null for a new post. */
  base: string | null;
};

const keyFor = (id: string | undefined) => `blog-draft:${id ?? "new"}`;

export function loadDraft<T>(id: string | undefined): LocalDraft<T> | null {
  try {
    const raw = localStorage.getItem(keyFor(id));
    const draft = raw ? JSON.parse(raw) : null;
    return draft?.fields ? draft : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses to store it (storage full or blocked). */
export function storeDraft<T>(id: string | undefined, draft: LocalDraft<T>): boolean {
  try {
    localStorage.setItem(keyFor(id), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(id: string | undefined): void {
  try {
    localStorage.removeItem(keyFor(id));
  } catch {
    // Storage is blocked, so nothing was stored either.
  }
}
