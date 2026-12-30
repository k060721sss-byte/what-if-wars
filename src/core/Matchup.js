// 상성표: 공격자 종류 → 상대 종류별 피해 배수 (없으면 1).
// 밸런스 기준: 1:1은 덩치 순, 상성이 맞으면 그걸 뒤집을 수 있게. 수치는 이 표 한 곳에서만 고친다.
// (현재 코뿔소만 연결됨. 나머지는 연결하며 채운다)
export const MATCHUP = {
  ballista: { ape: 0.6, rhino: 0.6, dragon: 1.6, mammoth: 5.8, trex: 0.7 },   // 석궁 화살 → 고릴라·코뿔소는 가죽이 두꺼워 덜 박힘, 드래곤·매머드는 1/4~1/5로 깎는 걸 상쇄. 매머드는 멀리선 defs의 thickFur가 다시 깎음 (느리고 커서 화살이 깊이 박힘)
  grenadier: { ape: 0.55, rhino: 0.7, dragon: 0.9, dog: 1.5, viking: 1.1, golem: 1.35, golemkin: 1.2, mammoth: 1.1, trex: 0.8 },   // 수류탄 → 덩치 큰 유닛에겐 덜 아픔 (뭉친 무리를 잡는 유닛). 들개는 자주 빗나가는 대신 맞으면 크게 다침
  eagle: { rhino: 0.85, dragon: 0.52, golem: 0.7 },   // (드래곤 비늘엔 발톱이 얕음) 독수리 발톱 → 코뿔소 가죽엔 얕게, 방패병은 방패를 낚아챔 (나머지 유닛은 낚아챔: core/Lift.js)
  trex: { dragon: 0.5, mammoth: 0.75, golem: 0.8 }, trexBlunt: { dragon: 0.5, mammoth: 0.75, golem: 1.1, golemkin: 1.1 },   // (trexBlunt = 머리·발·꼬리로 때릴 때) 티라노 이빨 → 드래곤 비늘은 잘 안 뚫림 (코스트가 두 배인 드래곤을 혼자 이기지 못하게)
  saber: { trex: 0.8, mammoth: 0.9, ape: 0.75, rhino: 1.05, golem: 0.25, golemkin: 0.35 },   // 검치호 송곳니 → 코뿔소(같은 코스트에서 반반), 돌에는 거의 안 박히고 출혈도 없음 (core/Bleed.js)
  rhino: { ape: 1.6, golem: 2, mammoth: 1.35, trex: 1.05, dragon: 1.4 },   // 코뿔소 → 고릴라 (고릴라 2마리와 5:5). 뿔은 큰 유닛의 가죽도 뚫음 (기존 동물이 고대 유닛에 밀리지 않게)
  rhinoGore: { ape: 1.6, golem: 2, mammoth: 1.2, trex: 2.1, dragon: 1.4 },   // 코뿔소가 붙어서 뿔로 받을 때 (폰처럼 가까이서 시작해 달릴 거리가 없어도 싸울 수 있게)
  ape: { golem: 1.9, trex: 1.1, mammoth: 1.2, dragon: 1.4 }, viking: { golem: 0.95 }, dog: { golem: 0.8, mammoth: 1.25 },   // 돌에는 무거운 주먹이 잘 먹히고 이빨은 안 박힘. 들개는 대신 큰 유닛을 물어 피를 흘리게 함 (defs dog.bigBleed)
  golem: { ape: 0.75, dragon: 0.6 }, boulder: { dragon: 0.8 },
  icewitch: { trex: 0.46, dragon: 0.42, golem: 0.29, saber: 0.41, ape: 0.27, mammoth: 1.9, rhino: 1.2, viking: 0.75, dog: 1.55, chicken: 0.55, soldier: 1.9, grenadier: 1.55, eagle: 1.9 },   // 얼음 창 → 큰 적 하나는 냉기로 묶고 계속 쏠 수 있어 덜 아프게, 떼로 오는 적에겐 더 아프게 (매머드는 털가죽이 깎는 걸 상쇄)
  mammoth: { ape: 0.62, rhino: 0.92, golem: 1.55, dragon: 2.1, trex: 1.95 },   // 매머드 상아 → 고릴라·코뿔소는 덩치로 버팀, 돌은 들이받으면 부서짐 (같은 코스트에서 5:5)
};
export const matchup = (atk, tgt) => (MATCHUP[atk] && MATCHUP[atk][tgt]) || 1;
