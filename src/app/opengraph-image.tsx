import { ImageResponse } from "next/og";

export const alt = "ExpenStream · Spend by the day";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#eeeae1",
          color: "#1b1a17",
          fontSize: 72,
          fontWeight: 700,
          letterSpacing: -2,
        }}
      >
        ExpenStream · Spend by the day
      </div>
    ),
    size,
  );
}
