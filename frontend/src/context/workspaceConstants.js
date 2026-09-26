/** Shared values for the workspace preferences (see WorkspaceContext.jsx) */

export const CHAT_POSITIONS = [
  { id: "right", label: "Docked right", icon: "PanelRight" },
  { id: "left", label: "Docked left", icon: "PanelLeft" },
  { id: "float", label: "Floating window", icon: "PictureInPicture2" }
];

export const CHAT_WIDTH = { min: 320, max: 560, default: 380 };

/** Fired when a conversation marks messages as read, so dashboards can clear their unread counts */
export const CHAT_READ_EVENT = "skillnest:chat-read";
