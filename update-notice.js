"use strict";

// Shown only when the repository changed a file Chrome won't let the extension update itself (see sw.js).
globalThis.chrome?.runtime?.sendMessage?.('needs-manual-update').then(needed => {
  if (!needed) return;
  const link = document.createElement('a');
  link.id = 'update-notice';
  link.tabIndex = -1; // Search fields own the normal Tab sequence.
  link.href = 'https://github.com/Smartin524/searcher#自动更新';
  link.textContent = '这次更新需要手动安装，查看步骤';
  document.body.append(link);
}).catch(() => {});
