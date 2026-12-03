import React from "react";
export const Button = ({
  children,
  onClick,
  disabled = false,
  secondary = false,
  danger = false,
}) => (
  <button
    type="button"
    data-motion="press"
    className={
      "action " + (secondary ? "secondary " : "") + (danger ? "danger" : "")
    }
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </button>
);
