import React from "react";
import { motion, AnimatePresence } from "motion/react";
import * as I from "lucide-react";
import { ease } from "../../motion-system";

export default function EditorAttachments({ draft, change, attach }) {
  return <>
            <label className="action secondary">
              <I.Paperclip size={18} /> Tambah lampiran
              <input
                hidden
                type="file"
                multiple
                accept="image/*,application/pdf,text/plain"
                onChange={attach}
              />
            </label>
            <AnimatePresence initial={false}>
              {(draft.attachments || []).map((a, i) => (
                <motion.div
                  className="record"
                  key={i}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -5 }}
                  transition={{ duration: 0.18, ease }}
                >
                  <span className="grow">{a.name}</span>
                  <button
                    onClick={() =>
                      change(
                        "attachments",
                        draft.attachments.filter((_, j) => i !== j),
                      )
                    }
                  >
                    <I.X size={18} />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
  </>;
}
