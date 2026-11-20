import { createElement, isValidElement } from "react";
import { Text } from "react-native";

const HOOK = /^use([A-Z0-9]|$)/;
const COMPONENT = /^[A-Z]/;
const FLAG = /^(is|has|should|can|did|was)[A-Z]/;
const ABSENT = new Set(["error", "errors", "loading", "pending"]);
// Keys that must not look present: promises, React elements, module interop and class checks.
const NOT_THERE = new Set(["then", "$$typeof", "__esModule", "prototype", "toJSON"]);
const TUPLE_LENGTH = 2;

/** Renders a stubbed component's children, wrapping bare text so React Native accepts it. */
function children(props) {
  const content = props.children;
  if (content === undefined || content === null) return null;
  if (typeof content === "string" || typeof content === "number") return createElement(Text, null, content);
  return isValidElement(content) || Array.isArray(content) ? content : null;
}

/**
 * A stand-in for anything an app-only module exports. Hooks return fake data, components render their
 * children, and any other value reads as empty text, a false flag, or another fake.
 */
export function fake(name) {
  const target = function stub() {};
  return new Proxy(target, {
    get(_target, key) {
      if (key === Symbol.toPrimitive) return () => "";
      if (key === Symbol.iterator)
        return () =>
          Array.from({ length: TUPLE_LENGTH }, (_, index) => fake(String(index)))[Symbol.iterator]();
      if (typeof key !== "string" || NOT_THERE.has(key) || ABSENT.has(key)) return undefined;
      if (FLAG.test(key)) return false;
      if (key === "length") return 0;
      return fake(key);
    },
    apply(_target, _this, args) {
      if (HOOK.test(name)) return fake(`${name}()`);
      const [props] = args;
      if (COMPONENT.test(name) && props !== null && typeof props === "object") return children(props);
      return fake(`${name}()`);
    },
    construct() {
      return fake(`new ${name}`);
    },
  });
}
