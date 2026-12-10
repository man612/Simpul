import React from "react";
import { motion, AnimatePresence } from "motion/react";
import * as I from "lucide-react";
import { Button } from "../../components/ActionButton";
import { uid } from "../../model";
import { selectionHaptic } from "../../native/haptics";
import { ease } from "../../motion-system";

export default function EditorChecklist({ draft, change }) {
  return <>
            {(draft.kind === "note" || draft.kind === "task") && (
              <div className="surface">
                <h2>Checklist</h2>
                <AnimatePresence initial={false} mode="popLayout">
                  {(draft.checklist || []).map((t, i) => (
                    <motion.div
                      key={t.id || i}
                      className="checkrow"
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.18, ease }}
                    >
                      <button
                        type="button"
                        className={"motion-check " + (t.done ? "checked" : "")}
                        role="checkbox"
                        aria-checked={t.done}
                        aria-label={"Checklist " + (t.text || i + 1)}
                        onClick={() => {
                          selectionHaptic();
                          change(
                            "checklist",
                            draft.checklist.map((x, j) =>
                              j === i ? { ...x, done: !x.done } : x,
                            ),
                          );
                        }}
                      >
                        <AnimatePresence initial={false}>
                          {t.done && (
                            <motion.span
                              key="check"
                              initial={{ scale: 0.5, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              exit={{ scale: 0.5, opacity: 0 }}
                              transition={{ duration: 0.16 }}
                            >
                              <I.Check size={15} />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </button>
                      <input
                        className="field"
                        value={t.text}
                        onChange={(e) =>
                          change(
                            "checklist",
                            draft.checklist.map((x, j) =>
                              j === i ? { ...x, text: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      <button
                        onClick={() =>
                          change(
                            "checklist",
                            draft.checklist.filter((_, j) => j !== i),
                          )
                        }
                      >
                        <I.X size={16} />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
                <Button
                  secondary
                  onClick={() =>
                    change("checklist", [
                      ...(draft.checklist || []),
                      { id: uid(), text: "", done: false },
                    ])
                  }
                >
                  Tambah item
                </Button>
              </div>
            )}
  </>;
}
