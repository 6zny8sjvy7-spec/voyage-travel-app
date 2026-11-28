// Mount only beside the existing homepage notification button. No bottom-nav insertion.
// Badge is derived from current room unread state; do not create separate chat notification records.
export function mountChatEntry({host,onOpen,initialBadge=""}){
 if(!host||typeof onOpen!=="function")throw Error("CHAT_ENTRY_CONTEXT");
 const doc=host.ownerDocument,button=doc.createElement("button"),label=doc.createElement("span"),badge=doc.createElement("span");
 button.type="button";button.className="voyage-chat-entry";button.setAttribute("aria-label","旅伴聊天室");button.style.cssText="position:relative;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;background:#fff;color:#27324c;border:1px solid #eae3dc;border-radius:999px;padding:7px 10px;font:inherit;font-size:12px;font-weight:700;box-shadow:0 2px 8px #27324c12";
 label.textContent="💬 聊天";badge.style.cssText="background:#c84242;color:white;min-width:17px;border-radius:999px;padding:1px 4px;text-align:center;font-size:10px;line-height:15px";
 button.append(label,badge);host.append(button);
 let busy=false,disposed=false;
 function setBadge(value){if(disposed)return;const v=String(value??"");if(!/^(?:[1-9][0-9]{0,2}\+?|•)?$/.test(v))throw Error("CHAT_BADGE_INVALID");badge.textContent=v;badge.hidden=!v;button.setAttribute("aria-label",v?"旅伴聊天室，有未讀訊息 "+v:"旅伴聊天室")}
 button.addEventListener("click",async()=>{if(busy||disposed)return;busy=true;try{await onOpen()}finally{busy=false}});
 setBadge(initialBadge);
 return {setBadge,dispose(){disposed=true;button.remove()}};
}
