// The same page runs in the computer's window (Electron) and on the phone (nodeapk's WebView), served by the same
// server. Few things differ: the computer shows the share code and the phone scans it, and only the computer has a
// zoom of its own.

export const isAndroid = /Android/.test(navigator.userAgent);
export const isDesktop = !isAndroid;
