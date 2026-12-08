// #2487: the page's item sheet store (components/ui/item-sheet-store.ts). Where focus goes back when the sheet closes:
// the opening item, read by the sheet's finalFocus after Base UI has already cleared the request (clearSheet). A read
// while the sheet still shows the item (StrictMode runs the focus manager's cleanup once as the sheet opens, in
// development) must not let the item go, or the real close has nothing to go back to.
import assert from "node:assert/strict";
import test from "node:test";
import { clearSheet, closeSheet, openSheet, sheetReturnFocus, sheetState } from "../components/ui/item-sheet-store";

const item = (connected = true) => ({ isConnected: connected }) as unknown as HTMLElement;

test("닫힘이 끝난 뒤(요청 없음) 읽으면 연 아이템, 그 뒤 읽기는 아이템을 놓음", () => {
  const trigger = item();
  openSheet({ id: "a", trigger });
  closeSheet("a");
  clearSheet();
  assert.equal(sheetState().request, null);
  assert.equal(sheetReturnFocus(), trigger);
  assert.equal(sheetReturnFocus(), null);
});

test("시트가 아이템을 보이는 동안 읽어도(StrictMode 재실행) 닫힘 뒤 읽기는 그 아이템", () => {
  const trigger = item();
  openSheet({ id: "b", trigger });
  assert.equal(sheetReturnFocus(), trigger);
  closeSheet("b");
  clearSheet();
  assert.equal(sheetReturnFocus(), trigger);
});

test("연 아이템이 페이지에서 사라졌으면 돌아갈 곳 없음", () => {
  openSheet({ id: "c", trigger: item(false) });
  closeSheet("c");
  clearSheet();
  assert.equal(sheetReturnFocus(), null);
});
