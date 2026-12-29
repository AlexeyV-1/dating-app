import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

const REASONS = [
  ["spam", "Спам"],
  ["fake", "Фейк"],
  ["abuse", "Оскорбления"],
  ["nudity", "Непристойный контент"],
  ["other", "Другое"],
];

export default function ReportButton({ reportedId }) {
  // Этап: null | "choose" | "other" | "confirm" | "done"
  const [phase, setPhase] = useState(null);
  // Выбранная причина — отдельная переменная, чтобы не путалась с этапом
  const [reason, setReason] = useState(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  const close = () => {
    clearTimeout(timerRef.current);
    setPhase(null);
    setReason(null);
    setComment("");
  };

  const scheduleClose = () => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(close, 2000);
  };

  const send = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("reports").insert({
        reporter_id: user.id,
        reported_id: reportedId,
        reason,
        ...(reason === "other" && comment.trim()
          ? { comment: comment.trim() }
          : {}),
      });
      if (error) throw error;
      setPhase("done");
      scheduleClose();
    } catch (err) {
      console.error(
        "Не удалось отправить жалобу:",
        err.code, "|", err.message, "|", err.details, "|", err.hint
      );
      alert("Не удалось отправить жалобу");
    } finally {
      setBusy(false);
    }
  };

  const pickReason = (value) => {
    setReason(value);
    setPhase(value === "other" ? "other" : "confirm");
  };

  const chosenLabel = REASONS.find(([v]) => v === reason)?.[1];

  return (
    <>
      <button
        type="button"
        className="report-btn"
        title="Пожаловаться"
        onClick={() => phase === null && setPhase("choose")}
      >
        ⚑
      </button>

      {phase === "choose" && (
        <div className="report-overlay" onClick={() => !busy && close()}>
          <div className="report-menu" onClick={(e) => e.stopPropagation()}>
            <h3>Пожаловаться на анкету?</h3>
            {REASONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="report-option"
                onClick={() => pickReason(value)}
              >
                {label}
              </button>
            ))}
            <button type="button" className="report-cancel" onClick={close}>
              Отмена
            </button>
          </div>
        </div>
      )}

      {phase === "other" && (
        <div className="report-overlay" onClick={() => !busy && close()}>
          <div className="report-menu" onClick={(e) => e.stopPropagation()}>
            <h3>Что случилось?</h3>
            <textarea
              className="report-textarea"
              rows={4}
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Опишите проблему — это поможет быстрее разобраться"
              autoFocus
            />
            <div className="report-counter">{comment.length}/500</div>
            <button
              type="button"
              className="report-option primary"
              disabled={busy || !comment.trim()}
              onClick={send}
            >
              {busy ? "Отправляю..." : "Отправить жалобу"}
            </button>
            <button
              type="button"
              className="report-cancel"
              onClick={() => setPhase("choose")}
            >
              Назад
            </button>
          </div>
        </div>
      )}

      {phase === "confirm" && (
        <div className="report-overlay" onClick={() => !busy && close()}>
          <div className="report-menu" onClick={(e) => e.stopPropagation()}>
            <h3>Отправить жалобу: «{chosenLabel}»?</h3>
            <button
              type="button"
              className="report-option primary"
              disabled={busy}
              onClick={send}
            >
              {busy ? "Отправляю..." : "Отправить"}
            </button>
            <button
              type="button"
              className="report-cancel"
              onClick={() => setPhase("choose")}
            >
              Назад
            </button>
          </div>
        </div>
      )}

      {phase === "done" && (
        <div className="report-overlay" onClick={close}>
          <div className="report-menu report-done" onClick={(e) => e.stopPropagation()}>
            <div className="report-done-icon">✓</div>
            <h3>Жалоба отправлена</h3>
            <p>Спасибо, мы разберёмся</p>
            <button type="button" className="report-cancel" onClick={close}>
              Готово
            </button>
          </div>
        </div>
      )}
    </>
  );
}