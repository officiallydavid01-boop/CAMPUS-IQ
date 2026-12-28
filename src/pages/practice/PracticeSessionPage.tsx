import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, XCircle } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SkeletonText } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { QuestionPrompt } from "@/components/practice/QuestionPrompt";
import { useToast } from "@/components/ui/Toast";

import {
  getPracticeQuestions,
  getPracticeQuestionsByIds,
  getPracticeSessionAnswers,
  submitPracticeAnswer,
  endPracticeSession,
  getQuestionExplanation,
  type PracticeQuestion,
} from "@/services/practice/practiceService";

import { supabase } from "@/services/supabase/client";
import { ROUTES } from "@/app/router/routes";
import type { PracticeSession } from "@/types/database.types";

/**
 * The actual practice flow: one question at a time, immediate
 * right/wrong feedback + explanation once answered (Master Spec section
 * 34: "track correctness, attempts, accuracy... instant feedback" is the
 * whole point of practice mode, unlike exams).
 */
export function PracticeSessionPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [session, setSession] = useState<PracticeSession | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [startedAt, setStartedAt] = useState<number>(Date.now());

  
useEffect(() => {
  if (!id) return;

  let cancelled = false;

  (async () => {
    try {
      const { data: sessionRow, error } = await supabase
        .from("practice_sessions")
        .select("*")
        .eq("id", id)
        .single();

      if (error) throw error;
      if (cancelled) return;

      if (sessionRow.ended_at) {
        navigate(ROUTES.practice);
        return;
      }

      setSession(sessionRow);

      const storageKey = `campusiq:practice-session:${id}:question-ids`;

      let questionIds: string[] = [];

      const savedIds = localStorage.getItem(storageKey);

      if (savedIds) {
        try {
          const parsed = JSON.parse(savedIds);
          if (Array.isArray(parsed) && parsed.every((value) => typeof value === "string")) {
            questionIds = parsed;
          }
        } catch {
          localStorage.removeItem(storageKey);
        }
      }

      let qs: PracticeQuestion[];

      if (questionIds.length > 0) {
        qs = await getPracticeQuestionsByIds(questionIds);
      } else {
        qs = await getPracticeQuestions({
          courseId: sessionRow.course_id ?? undefined,
          topicId: sessionRow.mode === "topic"
            ? sessionRow.topic_id ?? undefined
            : undefined,
          count: 10,
          mode: sessionRow.mode,
          studentId: sessionRow.student_id,
        });

        questionIds = qs.map((item) => item.question.id);

        if (questionIds.length > 0) {
          localStorage.setItem(storageKey, JSON.stringify(questionIds));
        }
      }

      if (cancelled) return;

      const savedAnswers = await getPracticeSessionAnswers(id);
      if (cancelled) return;

      const answeredIds = new Set(
        savedAnswers.map((answer) => answer.question_id)
      );

      const firstUnanswered = qs.findIndex(
        (item) => !answeredIds.has(item.question.id)
      );

      const resumeIndex = firstUnanswered === -1
        ? Math.max(0, qs.length - 1)
        : firstUnanswered;

      setQuestions(qs);
      setIndex(resumeIndex);

      // If every question has already been answered, restore the
      // final answer so the student can finish the session normally.
      if (qs.length > 0 && firstUnanswered === -1) {
        const lastQuestion = qs[resumeIndex];
        const lastAnswer = savedAnswers.find(
          (answer) => answer.question_id === lastQuestion.question.id
        );

        if (lastAnswer) {
          setSelectedOptionId(lastAnswer.selected_option_id);
          setAnswerText(lastAnswer.answer_text ?? "");
          setIsCorrect(lastAnswer.is_correct);
          setHasSubmittedAnswer(true);

          const savedExplanation = await getQuestionExplanation(
            lastQuestion.question.id
          );

          if (!cancelled) setExplanation(savedExplanation);
        }
      }
    } catch (error) {
      console.error("Practice session recovery failed:", error);
      showToast("Couldn't restore your practice session. Please try again.", "error");
    } finally {
      if (!cancelled) {
        setIsLoading(false);
        setStartedAt(Date.now());
      }
    }
  })();

  return () => {
    cancelled = true;
  };
}, [id, navigate, showToast]);


  const current = questions[index];
  const isMultipleChoice = current?.question.question_type === "multiple_choice" || current?.question.question_type === "true_false";

  async function handleSubmitAnswer() {
    if (!session || !current) return;
    setIsSubmitting(true);
    try {
      const answer = await submitPracticeAnswer({
        practiceSessionId: session.id,
        questionId: current.question.id,
        selectedOptionId: selectedOptionId ?? undefined,
        answerText: isMultipleChoice ? undefined : answerText,
        responseTimeMs: Date.now() - startedAt,
      });
      setIsCorrect(answer.is_correct);
      setHasSubmittedAnswer(true);
      getQuestionExplanation(current.question.id)
        .then(setExplanation)
        .catch(() => {
          // Non-critical — the answer already submitted successfully;
          // just show no explanation rather than an error toast.
        });

} catch (error) {
  console.error("Practice answer submission failed:", error);

  // The server may have saved the answer even if the response
  // was interrupted. Check before allowing another submission.
  try {
    const savedAnswers = await getPracticeSessionAnswers(session.id);
    const savedAnswer = savedAnswers.find(
      (answer) => answer.question_id === current.question.id
    );

    if (savedAnswer) {
      setSelectedOptionId(savedAnswer.selected_option_id);
      setAnswerText(savedAnswer.answer_text ?? "");
      setIsCorrect(savedAnswer.is_correct);
      setHasSubmittedAnswer(true);

      const savedExplanation = await getQuestionExplanation(
        current.question.id
      );
      setExplanation(savedExplanation);
      return;
    }
  } catch (recoveryError) {
    console.error("Answer recovery failed:", recoveryError);
  }

  showToast("Couldn't submit that answer. Please try again.", "error");
} finally {

      setIsSubmitting(false);
    }
  }

  function handleNext() {
    setSelectedOptionId(null);
    setAnswerText("");
    setIsCorrect(null);
    setHasSubmittedAnswer(false);
    setExplanation(null);
    setStartedAt(Date.now());
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
    } else {
      handleFinish();
    }
  }

  async function handleFinish() {
    if (session) await endPracticeSession(session.id).catch(() => {});
    navigate(ROUTES.practice);
  }

  if (isLoading) {
    return (
      <div className="container" style={{ paddingBlock: "var(--space-8)", maxWidth: "600px" }}>
        <SkeletonText lines={5} />
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="container" style={{ paddingBlock: "var(--space-8)", maxWidth: "600px" }}>
        <EmptyState
          title={session?.mode === "weak_topic" ? "No weak-topic questions yet." : "No practice questions available yet."}
          description={session?.mode === "weak_topic" ? "Answer some questions first. Questions you miss will appear here for targeted revision." : "Check back once your institution's Admin publishes some."}
        />
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingBlock: "var(--space-8)", maxWidth: "600px" }}>
      <div className="cluster" style={{ justifyContent: "space-between", marginBottom: "var(--space-6)" }}>
        <Badge tone="neutral">
          Question {index + 1} of {questions.length}
        </Badge>
        {session && (
          <Badge tone="accent">
            {session.correct_count} correct
          </Badge>
        )}
      </div>

      <GlassCard className="stack" style={{ gap: "var(--space-5)" }}>
<QuestionPrompt content={current.question.prompt} />
        {isMultipleChoice ? (
          <div className="stack" style={{ gap: "var(--space-2)" }}>
            {current.options.map((opt) => {
              const isSelected = selectedOptionId === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => isCorrect === null && setSelectedOptionId(opt.id)}
                  disabled={hasSubmittedAnswer}
                  className="cluster"
                  style={{
                    justifyContent: "flex-start",
                    gap: "var(--space-3)",
                    padding: "var(--space-3) var(--space-4)",
                    borderRadius: "var(--radius-md)",
                    border: `1px solid ${isSelected ? "var(--accent-cyan)" : "var(--border-glass)"}`,
                    background: isSelected ? "rgba(0, 229, 255, 0.08)" : "var(--bg-surface-secondary)",
                    color: "var(--text-primary)",
                    textAlign: "left",
                    cursor: isCorrect === null ? "pointer" : "default",
                  }}
                >
                  {opt.option_text}
                </button>
              );
            })}
          </div>
        ) : (
          <input
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
            disabled={hasSubmittedAnswer}
            placeholder="Type your answer"
            style={{ background: "var(--bg-surface-secondary)", border: "1px solid var(--border-glass)", borderRadius: "var(--radius-md)", padding: "var(--space-3) var(--space-4)", color: "var(--text-primary)" }}
          />
        )}

        {isCorrect !== null && (
          <div
            className="cluster"
            style={{ gap: "var(--space-2)", padding: "var(--space-3)", borderRadius: "var(--radius-md)", background: isCorrect ? "var(--color-success-bg)" : "var(--color-error-bg)" }}
          >
            {isCorrect ? <CheckCircle2 size={18} style={{ color: "var(--color-success)" }} /> : <XCircle size={18} style={{ color: "var(--color-error)" }} />}
            <span style={{ fontSize: "var(--text-sm)" }}>{isCorrect ? "Correct!" : "Not quite."}</span>
          </div>
        )}

        {hasSubmittedAnswer && isCorrect === null && (
          <p role="status" style={{ fontSize: "var(--text-sm)", color: "var(--color-warning)" }}>Response recorded. This question needs self-review rather than automatic grading.</p>
        )}
{hasSubmittedAnswer && explanation && (
  <div
    style={{
      padding: "var(--space-3)",
      borderRadius: "var(--radius-md)",
      background: "var(--bg-surface-secondary)",
      color: "var(--text-secondary)",
      lineHeight: 1.7,
    }}
  >
    <strong>Explanation</strong>
    <p>{explanation}</p>
  </div>
)}

        <div className="cluster" style={{ justifyContent: "flex-end", gap: "var(--space-3)" }}>
          {!hasSubmittedAnswer ? (
            <Button onClick={handleSubmitAnswer} isLoading={isSubmitting} disabled={!selectedOptionId && !answerText}>
              Check answer
            </Button>
          ) : (
            <Button onClick={handleNext}>{index + 1 < questions.length ? "Next question" : "Finish"}</Button>
          )}
        </div>
      </GlassCard>
    </div>
  );
}
