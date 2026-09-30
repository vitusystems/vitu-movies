import React, { useState, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useColors } from "@/hooks/useColors";

type Props = Omit<PressableProps, "children" | "style"> & {
  children?: ReactNode;
  style?: PressableProps["style"];
  focusedStyle?: StyleProp<ViewStyle>;
};

export function RemotePressable({
  children,
  focusedStyle,
  onBlur,
  onFocus,
  style,
  ...props
}: Props) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      {...props}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={(state) => [
        typeof style === "function" ? style(state) : style,
        Platform.isTV && focused ? styles.focused : null,
        Platform.isTV && focused ? focusedStyle : null,
      ]}
    >
      {children}
      {Platform.isTV && focused ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            styles.focusRing,
            { borderColor: colors.primary },
            focusedStyle,
          ]}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  focused: {
    zIndex: 20,
    elevation: 8,
    transform: [{ scale: 1.04 }],
  },
  focusRing: {
    borderWidth: 3,
    borderRadius: 10,
  },
});