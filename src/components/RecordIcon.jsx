import React from "react";
import { Box, FileText } from "lucide-react";
import { systems, kinds } from "../model";
export const Icon = ({ kind, system, size = 20 }) => {
  const C =
    kind === "device"
      ? systems.find((x) => x[0] === system)?.[2] || Box
      : kinds[kind]?.[1] || FileText;
  return <C size={size} />;
};
