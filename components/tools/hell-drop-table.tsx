// 드랍 테이블 (backlog row 11): the fixed reward of one key at every stage 0-10, as the data file has it, for the kind and
// key level chosen above. Amounts only: what the result above prices is shown here unpriced, so nothing is computed.
// Server-drawn with the page (static data), so it never arrives later; the chosen stage's column is marked.
import { FpEnd } from "@/components/ui/fp-end";
import { STAGES, dropTable, type DropRow, type HellKind } from "@/lib/tools/hell-reward";
import styles from "./hell-reward.module.css";

function Row({ row, stage }: { row: DropRow; stage: number }) {
  return (
    <tr>
      <th scope="row">
        <span className={styles.dropName}>
          {row.label}
          {row.bound && <span className={styles.dropTag}> (귀속)</span>}
        </span>
        {row.choice && <span className={styles.dropChoice}>{row.choice}</span>}
      </th>
      {row.cells.map((cell, s) => (
        <td key={s} data-current={s === stage || undefined}>
          {cell ?? (
            <>
              <span aria-hidden="true">–</span>
              <span className={styles.sr}>없음</span>
            </>
          )}
        </td>
      ))}
    </tr>
  );
}

export function HellDropTable({ kind, kindLabel, level, stage }: { kind: HellKind; kindLabel: string; level: number; stage: number }) {
  const { rows, base } = dropTable(kind, level);
  const head = (
    <tr>
      <th scope="col">보상</th>
      {STAGES.map((s) => (
        <th key={s} scope="col" data-current={s === stage || undefined} aria-current={s === stage || undefined}>
          {`${s}단계`}
        </th>
      ))}
    </tr>
  );
  return (
    <section className={styles.drops} aria-labelledby="hell-drops-heading">
      <h2 id="hell-drops-heading" className={styles.sectionTitle}>
        {kindLabel} {level} 단계별 드랍 표
      </h2>
      <p className={styles.note}>
        열쇠 1개의 단계별 고정 보상 수량이에요. 값은 위에서 지금 시세로 셈하고, 여기에는 수량만 보여 줘요. 고른 단계는
        칸 바탕을 칠해 보여 줘요.
      </p>
      {/* Wider than a phone: the table scrolls inside its own box (the page never scrolls sideways), the reward
          column stays put. Focusable so a keyboard can scroll it. */}
      <div className={styles.dropScroll} role="region" aria-labelledby="hell-drops-heading" tabIndex={0}>
        {/* Drawn once whole (data-fp-whole, as the stage table beside the result): a first HTML cut inside it would
            measure the columns again as each later, wider row came in. */}
        <table className={styles.dropTable} data-fp-whole="">
          <caption className={styles.sr}>
            {kindLabel} {level} 단계별 고정 보상 수량(0~10단계)
          </caption>
          <thead>{head}</thead>
          <tbody>
            {rows.map((row) => (
              <Row key={row.id} row={row} stage={stage} />
            ))}
          </tbody>
          {base && (
            <tbody>
              <tr>
                <th scope="colgroup" colSpan={STAGES.length + 1} className={styles.dropGroup}>
                  기본 보상(어느 상자든 함께)
                </th>
              </tr>
              {base.map((row) => (
                <Row key={row.id} row={row} stage={stage} />
              ))}
            </tbody>
          )}
          <FpEnd />
        </table>
      </div>
      <p className={styles.note}>
        {kind === "abyss"
          ? "나락 상자에는 기본 보상이 없어요. '–'는 그 단계 보상에 없는 품목이에요."
          : "기본 보상은 풍요 상자면 10배예요. '–'는 그 단계 보상에 없는 품목이에요."}
      </p>
    </section>
  );
}
