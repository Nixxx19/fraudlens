import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import * as d3 from "d3";
import axios from "axios";

interface RingNode {
  id: string;
  type: "user" | "device" | "ip";
  label: string;
  risk: number;
  transactions?: string[];
}

interface RingLink {
  source: string;
  target: string;
  relation: string;
}

interface RingData {
  nodes: RingNode[];
  links: RingLink[];
}

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  type: "user" | "device" | "ip";
  label: string;
  risk: number;
  transactions?: string[];
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  relation: string;
}

export default function FraudRings() {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [selectedNode, setSelectedNode] = useState<SimNode | null>(null);
  const [loading, setLoading] = useState(true);

  const buildGraph = useCallback(
    (data: RingData) => {
      if (!svgRef.current || !containerRef.current) return;

      const container = containerRef.current;
      const width = container.clientWidth;
      const height = 600;

      const svg = d3
        .select(svgRef.current)
        .attr("width", width)
        .attr("height", height);

      svg.selectAll("*").remove();

      // Color scale for risk
      const riskColor = d3
        .scaleLinear<string>()
        .domain([0, 0.5, 1])
        .range(["#22c55e", "#eab308", "#ef4444"]);

      // Node size by type
      const nodeSize = (type: string) =>
        type === "user" ? 14 : type === "device" ? 12 : 10;

      // Create simulation nodes/links
      const nodes: SimNode[] = data.nodes.map((n) => ({ ...n }));
      const links: SimLink[] = data.links.map((l) => ({
        source: l.source,
        target: l.target,
        relation: l.relation,
      }));

      // Force simulation
      const simulation = d3
        .forceSimulation<SimNode>(nodes)
        .force(
          "link",
          d3
            .forceLink<SimNode, SimLink>(links)
            .id((d) => d.id)
            .distance(80)
        )
        .force("charge", d3.forceManyBody().strength(-200))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collision", d3.forceCollide().radius(25))
        .force("x", d3.forceX(width / 2).strength(0.05))
        .force("y", d3.forceY(height / 2).strength(0.05));

      // Zoom behavior
      const zoomG = svg.append("g");

      const zoom = d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.3, 5])
        .on("zoom", (event) => {
          zoomG.attr("transform", event.transform);
        });

      svg.call(zoom);

      // Arrow markers for edges
      zoomG
        .append("defs")
        .append("marker")
        .attr("id", "arrowhead")
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 20)
        .attr("refY", 0)
        .attr("markerWidth", 6)
        .attr("markerHeight", 6)
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-5L10,0L0,5")
        .attr("fill", "#4b5563");

      // Links
      const link = zoomG
        .append("g")
        .selectAll("line")
        .data(links)
        .join("line")
        .attr("stroke", "#4b5563")
        .attr("stroke-width", 1.5)
        .attr("stroke-opacity", 0.6);

      // Link labels
      const linkLabel = zoomG
        .append("g")
        .selectAll("text")
        .data(links)
        .join("text")
        .attr("font-size", "9px")
        .attr("fill", "#6b7280")
        .attr("text-anchor", "middle")
        .text((d) => d.relation);

      // Tooltip
      const tooltip = d3
        .select(container)
        .append("div")
        .attr(
          "class",
          "absolute hidden bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-sm pointer-events-none z-50 shadow-xl"
        )
        .style("max-width", "250px");

      // Node groups
      const node = zoomG
        .append("g")
        .selectAll<SVGGElement, SimNode>("g")
        .data(nodes)
        .join("g")
        .attr("cursor", "pointer")
        .on("mouseover", function (event, d) {
          tooltip
            .classed("hidden", false)
            .html(
              `<div class="font-semibold text-white">${d.label}</div>
               <div class="text-gray-400 text-xs mt-1">Type: ${d.type}</div>
               <div class="text-xs mt-0.5" style="color: ${riskColor(d.risk)}">Risk: ${(d.risk * 100).toFixed(0)}%</div>
               ${d.transactions ? `<div class="text-gray-400 text-xs mt-0.5">${d.transactions.length} transactions</div>` : ""}`
            );
          const rect = container.getBoundingClientRect();
          tooltip
            .style("left", `${event.clientX - rect.left + 12}px`)
            .style("top", `${event.clientY - rect.top - 10}px`);
        })
        .on("mousemove", function (event) {
          const rect = container.getBoundingClientRect();
          tooltip
            .style("left", `${event.clientX - rect.left + 12}px`)
            .style("top", `${event.clientY - rect.top - 10}px`);
        })
        .on("mouseout", function () {
          tooltip.classed("hidden", true);
        })
        .on("click", function (_, d) {
          setSelectedNode(d);
        });

      // Draw different shapes per type
      node.each(function (d) {
        const el = d3.select(this);
        const size = nodeSize(d.type);
        const color = riskColor(d.risk);

        if (d.type === "user") {
          // Circle for users
          el.append("circle")
            .attr("r", size)
            .attr("fill", color)
            .attr("fill-opacity", 0.25)
            .attr("stroke", color)
            .attr("stroke-width", 2);
        } else if (d.type === "device") {
          // Rounded rectangle for devices
          el.append("rect")
            .attr("x", -size)
            .attr("y", -size)
            .attr("width", size * 2)
            .attr("height", size * 2)
            .attr("rx", 3)
            .attr("fill", color)
            .attr("fill-opacity", 0.25)
            .attr("stroke", color)
            .attr("stroke-width", 2);
        } else {
          // Triangle for IPs
          const triSize = size * 1.2;
          el.append("polygon")
            .attr(
              "points",
              `0,${-triSize} ${triSize},${triSize * 0.7} ${-triSize},${triSize * 0.7}`
            )
            .attr("fill", color)
            .attr("fill-opacity", 0.25)
            .attr("stroke", color)
            .attr("stroke-width", 2);
        }

        // Label below node
        el.append("text")
          .attr("text-anchor", "middle")
          .attr("y", size + 16)
          .attr("font-size", "10px")
          .attr("fill", "#9ca3af")
          .text(d.label.length > 16 ? d.label.slice(0, 14) + "..." : d.label);
      });

      // Drag behavior
      const drag = d3
        .drag<SVGGElement, SimNode>()
        .on("start", (event, d) => {
          if (!event.active) simulation.alphaTarget(0.3).restart();
          d.fx = d.x;
          d.fy = d.y;
        })
        .on("drag", (event, d) => {
          d.fx = event.x;
          d.fy = event.y;
        })
        .on("end", (event, d) => {
          if (!event.active) simulation.alphaTarget(0);
          d.fx = null;
          d.fy = null;
        });

      node.call(drag);

      // Tick
      simulation.on("tick", () => {
        link
          .attr("x1", (d) => (d.source as SimNode).x!)
          .attr("y1", (d) => (d.source as SimNode).y!)
          .attr("x2", (d) => (d.target as SimNode).x!)
          .attr("y2", (d) => (d.target as SimNode).y!);

        linkLabel
          .attr("x", (d) => ((d.source as SimNode).x! + (d.target as SimNode).x!) / 2)
          .attr("y", (d) => ((d.source as SimNode).y! + (d.target as SimNode).y!) / 2);

        node.attr("transform", (d) => `translate(${d.x},${d.y})`);
      });

      // Cleanup
      return () => {
        simulation.stop();
        tooltip.remove();
      };
    },
    [navigate]
  );

  useEffect(() => {
    const fetchRings = async () => {
      try {
        const res = await axios.get("/api/rings");
        buildGraph(res.data);
      } catch (err) {
        console.error("Failed to fetch rings:", err);
        buildGraph(generateDemoRingData());
      } finally {
        setLoading(false);
      }
    };
    fetchRings();
  }, [buildGraph]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Fraud Ring Analysis</h1>
          <p className="text-gray-400 mt-1">
            Force-directed graph of connected users, devices, and IPs
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-400">
          <div className="flex items-center gap-2">
            <svg width="16" height="16">
              <circle cx="8" cy="8" r="6" fill="none" stroke="#6b7280" strokeWidth="2" />
            </svg>
            User
          </div>
          <div className="flex items-center gap-2">
            <svg width="16" height="16">
              <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="#6b7280" strokeWidth="2" />
            </svg>
            Device
          </div>
          <div className="flex items-center gap-2">
            <svg width="16" height="16">
              <polygon points="8,1 15,13 1,13" fill="none" stroke="#6b7280" strokeWidth="2" />
            </svg>
            IP
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div
          ref={containerRef}
          className="card lg:col-span-3 relative overflow-hidden"
          style={{ padding: 0 }}
        >
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-800/50">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500" />
            </div>
          )}
          <svg ref={svgRef} className="w-full" style={{ minHeight: 600 }} />
        </div>

        {/* Side panel */}
        <div className="card space-y-4">
          <h2 className="text-lg font-semibold">Node Details</h2>
          {selectedNode ? (
            <div className="space-y-3">
              <div>
                <p className="text-xs text-gray-500 uppercase">ID</p>
                <p className="text-sm font-mono text-gray-200">{selectedNode.id}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase">Label</p>
                <p className="text-sm text-gray-200">{selectedNode.label}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase">Type</p>
                <p className="text-sm text-gray-200 capitalize">{selectedNode.type}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase">Risk Score</p>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 bg-gray-700 rounded-full h-2">
                    <div
                      className="h-2 rounded-full"
                      style={{
                        width: `${selectedNode.risk * 100}%`,
                        backgroundColor:
                          selectedNode.risk > 0.7
                            ? "#ef4444"
                            : selectedNode.risk > 0.4
                            ? "#eab308"
                            : "#22c55e",
                      }}
                    />
                  </div>
                  <span className="text-sm font-mono">
                    {(selectedNode.risk * 100).toFixed(0)}%
                  </span>
                </div>
              </div>
              {selectedNode.transactions && selectedNode.transactions.length > 0 && (
                <div>
                  <p className="text-xs text-gray-500 uppercase mb-2">Transactions</p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {selectedNode.transactions.map((txId) => (
                      <button
                        key={txId}
                        onClick={() => navigate(`/transaction/${txId}`)}
                        className="block w-full text-left text-xs font-mono text-indigo-400 hover:text-indigo-300 px-2 py-1.5 rounded hover:bg-gray-700/50 transition-colors"
                      >
                        {txId}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-500">
              Click a node in the graph to see its details and linked transactions.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function generateDemoRingData(): RingData {
  const nodes: RingNode[] = [];
  const links: RingLink[] = [];

  // Ring 1: 3 users sharing a device and IP
  const ring1Users = ["user-101", "user-102", "user-103"];
  const ring1Device = "device-A1";
  const ring1Ip = "ip-10.0.1.50";

  ring1Users.forEach((u) => {
    nodes.push({
      id: u,
      type: "user",
      label: u,
      risk: 0.6 + Math.random() * 0.35,
      transactions: [`tx-${Math.floor(Math.random() * 9000 + 1000)}`, `tx-${Math.floor(Math.random() * 9000 + 1000)}`],
    });
    links.push({ source: u, target: ring1Device, relation: "shared_device" });
    links.push({ source: u, target: ring1Ip, relation: "shared_ip" });
  });
  nodes.push({ id: ring1Device, type: "device", label: "iPhone 12 (A1)", risk: 0.8 });
  nodes.push({ id: ring1Ip, type: "ip", label: "10.0.1.50", risk: 0.75 });

  // Ring 2: 4 users, 2 devices, 1 IP
  const ring2Users = ["user-201", "user-202", "user-203", "user-204"];
  const ring2Devices = ["device-B1", "device-B2"];
  const ring2Ip = "ip-172.16.0.8";

  ring2Users.forEach((u, i) => {
    nodes.push({
      id: u,
      type: "user",
      label: u,
      risk: 0.3 + Math.random() * 0.6,
      transactions: [`tx-${Math.floor(Math.random() * 9000 + 1000)}`],
    });
    links.push({
      source: u,
      target: ring2Devices[i % 2],
      relation: "shared_device",
    });
    links.push({ source: u, target: ring2Ip, relation: "shared_ip" });
  });
  ring2Devices.forEach((d) => {
    nodes.push({ id: d, type: "device", label: d === "device-B1" ? "Pixel 7 (B1)" : "Galaxy S23 (B2)", risk: 0.55 });
  });
  nodes.push({ id: ring2Ip, type: "ip", label: "172.16.0.8", risk: 0.65 });
  links.push({ source: ring2Devices[0], target: ring2Devices[1], relation: "linked" });

  // Ring 3: smaller cluster
  const ring3Users = ["user-301", "user-302"];
  const ring3Device = "device-C1";
  ring3Users.forEach((u) => {
    nodes.push({
      id: u,
      type: "user",
      label: u,
      risk: 0.1 + Math.random() * 0.3,
      transactions: [`tx-${Math.floor(Math.random() * 9000 + 1000)}`],
    });
    links.push({ source: u, target: ring3Device, relation: "shared_device" });
  });
  nodes.push({ id: ring3Device, type: "device", label: "MacBook (C1)", risk: 0.2 });

  // Isolated high-risk user
  nodes.push({
    id: "user-400",
    type: "user",
    label: "user-400",
    risk: 0.92,
    transactions: [`tx-5555`, `tx-5556`, `tx-5557`],
  });
  nodes.push({ id: "ip-suspicious", type: "ip", label: "45.33.32.156 (TOR)", risk: 0.95 });
  links.push({ source: "user-400", target: "ip-suspicious", relation: "tor_exit" });

  return { nodes, links };
}
