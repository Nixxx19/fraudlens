import { useEffect, useRef } from "react";
import * as d3 from "d3";

interface ScoreGaugeProps {
  score: number; // 0 to 1
  size?: number;
}

export default function ScoreGauge({ score, size = 200 }: ScoreGaugeProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const width = size;
    const height = size * 0.65;
    const radius = size * 0.4;
    const cx = width / 2;
    const cy = height * 0.85;

    const g = svg
      .attr("width", width)
      .attr("height", height)
      .append("g")
      .attr("transform", `translate(${cx},${cy})`);

    // Background arc
    const arcBg = d3
      .arc<unknown>()
      .innerRadius(radius - 18)
      .outerRadius(radius)
      .startAngle(-Math.PI / 2)
      .endAngle(Math.PI / 2)
      .cornerRadius(9);

    g.append("path")
      .attr("d", arcBg({}) as string)
      .attr("fill", "#374151");

    // Color scale: green -> yellow -> red
    const colorScale = d3
      .scaleLinear<string>()
      .domain([0, 0.5, 1])
      .range(["#22c55e", "#eab308", "#ef4444"]);

    // Gradient definition
    const defs = svg.append("defs");
    const gradient = defs
      .append("linearGradient")
      .attr("id", "gauge-gradient")
      .attr("x1", "0%")
      .attr("x2", "100%");

    gradient.append("stop").attr("offset", "0%").attr("stop-color", "#22c55e");
    gradient.append("stop").attr("offset", "50%").attr("stop-color", "#eab308");
    gradient.append("stop").attr("offset", "100%").attr("stop-color", "#ef4444");

    // Score arc
    const endAngle = -Math.PI / 2 + Math.PI * Math.min(Math.max(score, 0), 1);

    const arcScore = d3
      .arc<unknown>()
      .innerRadius(radius - 18)
      .outerRadius(radius)
      .startAngle(-Math.PI / 2)
      .endAngle(endAngle)
      .cornerRadius(9);

    g.append("path")
      .attr("d", arcScore({}) as string)
      .attr("fill", colorScale(score));

    // Needle
    const needleAngle = -Math.PI / 2 + Math.PI * score;
    const needleLen = radius - 28;
    const nx = Math.cos(needleAngle) * needleLen;
    const ny = Math.sin(needleAngle) * needleLen;

    g.append("line")
      .attr("x1", 0)
      .attr("y1", 0)
      .attr("x2", nx)
      .attr("y2", ny)
      .attr("stroke", "#e5e7eb")
      .attr("stroke-width", 2.5)
      .attr("stroke-linecap", "round");

    g.append("circle").attr("r", 5).attr("fill", "#e5e7eb");

    // Score text
    g.append("text")
      .attr("text-anchor", "middle")
      .attr("y", -20)
      .attr("fill", colorScale(score))
      .attr("font-size", "28px")
      .attr("font-weight", "bold")
      .text((score * 100).toFixed(0));

    g.append("text")
      .attr("text-anchor", "middle")
      .attr("y", 0)
      .attr("fill", "#9ca3af")
      .attr("font-size", "11px")
      .text("FRAUD SCORE");

    // Labels
    g.append("text")
      .attr("text-anchor", "middle")
      .attr("x", -radius + 5)
      .attr("y", 16)
      .attr("fill", "#6b7280")
      .attr("font-size", "10px")
      .text("0");

    g.append("text")
      .attr("text-anchor", "middle")
      .attr("x", radius - 5)
      .attr("y", 16)
      .attr("fill", "#6b7280")
      .attr("font-size", "10px")
      .text("100");
  }, [score, size]);

  return <svg ref={svgRef} />;
}
