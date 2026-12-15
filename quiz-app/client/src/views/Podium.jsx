const MEDALS = ["🥇", "🥈", "🥉"];

// Топ-3 в виде подиума (золото/серебро/бронза), остальные — обычным списком.
// meProp: ник текущего участника, чтобы подсветить его строку в общем списке.
export default function Podium({ list, me }) {
  if (!list || list.length === 0) {
    return <p className="muted">Пока никто не набрал очков.</p>;
  }

  const top3 = list.slice(0, 3);
  const rest = list.slice(3);
  // Порядок отображения на подиуме: 2 место слева, 1 в центре (выше), 3 справа
  const order = [top3[1], top3[0], top3[2]].filter(Boolean);

  return (
    <>
      <div className="podium">
        {order.map((p) => {
          const rank = top3.indexOf(p) + 1;
          return (
            <div key={p.nickname} className={`podium-place place-${rank}`}>
              <div className="rank-name">
                {MEDALS[rank - 1]} {rank}. {p.nickname}
              </div>
              <div className="rank-score">{p.score} очков</div>
            </div>
          );
        })}
      </div>

      {rest.length > 0 && (
        <ol className="leaderboard">
          {rest.map((p, i) => (
            <li key={i} className={p.nickname === me ? "me" : ""}>
              <span>{p.nickname}</span>
              <span>{p.score}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
