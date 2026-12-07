"use client";

import { coverageLabel, type Character, type CharacterEnvelope } from "@/lib/character/model";
import { Panel } from "./panel";
import { Evidence, number } from "./parts";
import styles from "./detail.module.css";

const collectionLabels: Record<string, string> = {
  items: "항목",
  effects: "효과",
  slots: "슬롯",
  arkPassiveEffects: "패시브 각인",
  points: "포인트",
};

/** Source sections in players' words; a key this build does not know is left out (open strings). */
const sectionLabels: Record<string, string> = {
  equipment: "장비",
  engravings: "각인",
  gems: "보석",
  cards: "카드",
  arkPassive: "아크 패시브",
  arkGrid: "아크 그리드",
  siblings: "원정대",
  skills: "스킬",
  avatars: "아바타",
  collectibles: "내실",
};

export function EvidenceTab({
  data,
  envelope,
}: {
  data: Character;
  envelope: CharacterEnvelope;
}) {
  const findings = data.analysis.diagnostics.findings;
  // Only the sections with a name (P1: raw keys showed on screen).
  const sections = Object.entries(data.coverage)
    .filter(([key]) => Object.hasOwn(sectionLabels, key))
    .map(([key, value]) => ({ key, label: sectionLabels[key], value }));
  return (
    <div className={styles.layout}>
      {/* The rule version is for the record, not the reader (P1). */}
      <Panel title="세팅 점검 결과" wide>
        <p className={styles.muted}>
          점검 규칙을 늘려 가는 중인 베타 기능이에요. 정보 부족은 세팅 오류를
          뜻하지 않고, 확인 항목도 의도한 세팅일 수 있어요.
        </p>
        <p className={styles.muted}>세팅 해설 기능은 준비 중이에요.</p>
        {findings.length === 0 ? (
          <p className={styles.muted}>
            현재 규칙에서 발견된 확인 항목이 없어요. 모든 세팅이 완성됐다는 뜻은
            아니에요.
          </p>
        ) : (
          <ul className={styles.findings}>
            {findings.map((finding, i) => (
              <li key={`${finding.code}-${i}`} data-category={finding.category}>
                <span className={styles.findingCategory}>
                  {finding.category === "DATA_GAP"
                    ? "정보 부족"
                    : finding.category === "SETTING_CHECK"
                      ? "세팅 확인"
                      : "참고"}
                </span>
                <p>{finding.message}</p>
                {finding.observedCount !== null && (
                  <small>확인 {number(finding.observedCount)}개</small>
                )}
                <Evidence envelope={envelope} path={finding.evidencePath} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="원천 제공 상태" wide>
        <ul className={styles.coverageList}>
          {sections.map(({ key, label, value }) => {
            const state =
              typeof value === "string" || value === null ? value : value.state;
            return (
              <li key={key}>
                <strong>{label}</strong>
                <span data-state={state ?? undefined}>
                  {state ? coverageLabel(state) : "조회 안 함"}
                </span>
                {value && typeof value === "object" && (
                  <small>
                    {Object.entries(value.collections)
                      .filter(([name]) => Object.hasOwn(collectionLabels, name))
                      .map(
                        ([name, item]) =>
                          `${collectionLabels[name]} ${item ? coverageLabel(item) : "-"}`,
                      )
                      .join(" · ")}
                  </small>
                )}
              </li>
            );
          })}
        </ul>
        {/* What the two "not shown" states mean (P1). */}
        <p className={styles.muted}>
          데이터 미제공은 전투정보실이 그 정보를 주지 않은 것이고, 조회 안 함은 이번 조회에서 따로 불러오지 않은
          항목이에요.
        </p>
      </Panel>
    </div>
  );
}
