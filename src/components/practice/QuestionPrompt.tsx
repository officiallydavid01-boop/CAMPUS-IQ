
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";

const questionSanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "svg", "g", "path", "rect", "circle", "ellipse",
    "line", "polyline", "polygon", "text", "tspan",
    "defs", "marker", "title", "desc",
    "linearGradient", "stop", "clipPath",
  ],
  attributes: {
    ...defaultSchema.attributes,
    svg: ["xmlns", "viewBox", "width", "height", "preserveAspectRatio", "role", "aria-label"],
    g: ["transform", "fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin", "opacity"],
    path: ["d", "fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin", "fillRule", "transform", "opacity"],
    rect: ["x", "y", "width", "height", "rx", "ry", "fill", "stroke", "strokeWidth", "opacity"],
    circle: ["cx", "cy", "r", "fill", "stroke", "strokeWidth", "opacity"],
    ellipse: ["cx", "cy", "rx", "ry", "fill", "stroke", "strokeWidth", "opacity"],
    line: ["x1", "y1", "x2", "y2", "stroke", "strokeWidth", "strokeLinecap", "opacity"],
    polyline: ["points", "fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin"],
    polygon: ["points", "fill", "stroke", "strokeWidth", "strokeLinejoin"],
    text: ["x", "y", "dx", "dy", "fill", "fontSize", "fontFamily", "fontWeight", "textAnchor"],
    tspan: ["x", "y", "dx", "dy", "fill", "fontSize", "fontFamily", "fontWeight"],
    marker: ["id", "markerWidth", "markerHeight", "refX", "refY", "orient", "markerUnits", "viewBox"],
    linearGradient: ["id", "x1", "y1", "x2", "y2", "gradientUnits"],
    stop: ["offset", "stopColor", "stopOpacity"],
    clipPath: ["id", "clipPathUnits"],
  },
};

export function QuestionPrompt({ content }: { content: string }) {
  return (
    <div style={{
      minWidth: 0,
      overflowWrap: "anywhere",
      color: "var(--text-primary)",
      lineHeight: 1.7,
    }}>
      <ReactMarkdown
        rehypePlugins={[
          rehypeRaw,
          [rehypeSanitize, questionSanitizeSchema],
        ]}
        components={{
          svg: ({ children, ...props }) => (
            <svg
              {...props}
              style={{
                display: "block",
                maxWidth: "100%",
                height: "auto",
                margin: "1rem auto",
                ...props.style,
              }}
            >
              {children}
            </svg>
          ),
          p: ({ children }) => (
            <p style={{ margin: "0.4rem 0" }}>
              {children}
            </p>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
