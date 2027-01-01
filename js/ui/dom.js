export const $ = id => document.getElementById(id);

/** Tạo phần tử; nội dung luôn đi qua textContent nên không thể chèn HTML. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
}

export function setMessage(node, text, isError = false) {
  node.textContent = text;
  node.classList.toggle('warning-text', isError);
}

/** Khóa nút trong lúc chạy để tránh bấm hai lần; lỗi được hiện tại `statusNode`. */
export async function runAction(buttons, statusNode, action) {
  const active = [buttons].flat().filter(button => !button.disabled);
  active.forEach(button => { button.disabled = true; });
  setMessage(statusNode, '');
  try {
    return await action();
  } catch (error) {
    setMessage(statusNode, error.message, true);
    return undefined;
  } finally {
    active.forEach(button => { button.disabled = false; });
  }
}

/** Báo kết quả lưu trên máy trước, rồi cập nhật khi Drive hoàn tất. */
export function announceSaved(node, message, sync) {
  const waiting = `${message} Đang lưu lên Google Drive…`;
  setMessage(node, waiting);
  void sync.flush().then(saved => {
    if (node.textContent !== waiting) return;
    setMessage(node, saved ? `${message} Đã lưu lên Google Drive.` : `${message} Dữ liệu đã lưu trên máy, chưa lên Google Drive.`);
  });
}
