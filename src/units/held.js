// 공개 버전에서 잠시 내려 둔 유닛. 코드는 테스트 버전(/test/)과 똑같이 두고 메뉴·공유 링크·온라인에서만 가림.
// 다시 공개하려면 HELD에서 그 이름만 지우면 됨 (사용자가 올리라고 할 때만)
const HELD = ['golem', 'trex', 'saber', 'mammoth', 'icewitch'];
const all = import.meta.env?.DEV || /\/test\//.test(globalThis.location?.pathname || '');
export const held = all ? [] : HELD;
export const shown = (type) => !held.includes(type);
