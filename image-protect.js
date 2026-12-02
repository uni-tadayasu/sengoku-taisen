/* Discourage the browser's normal image-save gestures. This is not DRM. */
(function(){
'use strict';
const protectedSelector='[role="img"],img,svg image,canvas,.painted-art,.art-frame,.town-art,.town-board,.town-scene,.launch-art,.launch-visual,.launch-image,[data-art-url],[data-art-kind],[data-image-protected]';
const isImage=target=>!window.SengokuSelectionLock?.allowsSelection(target)&&target?.closest?.(protectedSelector);
document.addEventListener('contextmenu',event=>{if(isImage(event.target))event.preventDefault();});
document.addEventListener('dragstart',event=>{if(isImage(event.target))event.preventDefault();});
})();
