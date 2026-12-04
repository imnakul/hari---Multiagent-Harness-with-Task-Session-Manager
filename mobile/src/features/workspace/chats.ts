/**
 * Fork (Hari, L-469): the desktop's chats with no project, which its catalog
 * sends as one more project with this id (`MOBILE_CHATS_PROJECT_ID` there).
 * They have no checkout, so no worktrees, changes or files, and every phone
 * shows them, without being picked.
 */
export const CHATS_PROJECT_ID = ":chats";

export const isChatsProject = (projectId: string | undefined): boolean =>
  projectId === CHATS_PROJECT_ID;
