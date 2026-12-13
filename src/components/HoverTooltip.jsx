import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function HoverTooltip({
  anchor,
  children,
  id,
  onDismiss,
  container,
}) {
  const tooltipRef = useRef(null);
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    const { width, height } = tooltip.getBoundingClientRect();
    const center = anchor.left + anchor.width / 2;
    const left = Math.max(
      8,
      Math.min(center - width / 2, window.innerWidth - width - 8),
    );
    const above = anchor.top >= height + 18;
    tooltip.style.left = left + "px";
    tooltip.style.top =
      (above ? anchor.top - height - 10 : anchor.bottom + 10) + "px";
    tooltip.style.setProperty(
      "--tooltip-arrow",
      Math.max(12, Math.min(center - left, width - 12)) + "px",
    );
    tooltip.dataset.placement = above ? "above" : "below";
  }, [anchor, children]);
  useEffect(() => {
    if (!onDismiss) return;
    const escape = (event) => {
      if (event.key === "Escape") onDismiss();
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", onDismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", onDismiss, true);
      window.removeEventListener("resize", onDismiss);
    };
  }, [onDismiss]);
  return createPortal(
    <div className="fitpulse-tooltip" id={id} role="tooltip" ref={tooltipRef}>
      {children}
    </div>,
    container || document.body,
  );
}

// One listener set covers the existing icon controls, including dialogs rendered in portals.
export function IconTooltips() {
  const [tooltip, setTooltip] = useState(null);
  const id = useId();
  useEffect(() => {
    let active;
    let description;
    let nativeTitle;
    function restoreDescription() {
      if (!active) return;
      if (description === null) active.removeAttribute("aria-describedby");
      else active.setAttribute("aria-describedby", description);
      if (nativeTitle !== null) active.setAttribute("title", nativeTitle);
      active = null;
    }
    function hide() {
      restoreDescription();
      setTooltip(null);
    }
    function show(control, icon) {
      if (
        !control || control.disabled || !icon || control.matches('.date-picker-trigger') ||
        (control.closest("#fitpulse-sidebar, .fitpulse-bottom-nav, .fitpulse-more-list") &&
          !control.matches(".sidebar-theme-toggle, [role='switch']"))
      ) {
        hide();
        return;
      }
      restoreDescription();
      const text =
        control.getAttribute("aria-label") ||
        control.title ||
        control.textContent.trim();
      if (!text) return;
      active = control;
      description = control.getAttribute("aria-describedby");
      nativeTitle = control.getAttribute("title");
      control.removeAttribute("title");
      control.setAttribute(
        "aria-describedby",
        [description, id].filter(Boolean).join(" "),
      );
      setTooltip({
        text,
        anchor: icon.getBoundingClientRect(),
        container: control.closest("dialog"),
      });
    }
    function pointerOver(event) {
      if (event.pointerType !== "mouse") return;
      const icon = event.target.closest?.("svg");
      const control = icon?.closest("button, a");
      if (control === active) return;
      show(control, icon);
    }
    function pointerOut(event) {
      if (active && !active.contains(event.relatedTarget)) hide();
    }
    function focusIn(event) {
      const control = event.target.closest?.("button, a");
      show(control, control?.querySelector("svg"));
    }
    const escape = (event) => {
      if (event.key === "Escape" && active) {
        event.preventDefault();
        hide();
      }
    };
    document.addEventListener("pointerover", pointerOver);
    document.addEventListener("pointerout", pointerOut);
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", escape);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      restoreDescription();
      document.removeEventListener("pointerover", pointerOver);
      document.removeEventListener("pointerout", pointerOut);
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [id]);
  return (
    tooltip && (
      <HoverTooltip
        id={id}
        anchor={tooltip.anchor}
        container={tooltip.container}
      >
        {tooltip.text}
      </HoverTooltip>
    )
  );
}
