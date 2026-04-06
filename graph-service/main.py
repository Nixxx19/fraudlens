"""
FraudLens Graph Service - Fraud ring detection using Neo4j.
"""

import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from neo4j import GraphDatabase
from pydantic import BaseModel


NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "fraudlens123")

driver = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Connect to Neo4j on startup, close on shutdown."""
    global driver
    try:
        driver = GraphDatabase.driver(NEO4J_URI, auth=(NEO4J_USER, NEO4J_PASSWORD))
        driver.verify_connectivity()
        print(f"Connected to Neo4j at {NEO4J_URI}")

        # Create indexes for performance
        with driver.session() as session:
            session.run("CREATE INDEX IF NOT EXISTS FOR (u:User) ON (u.user_id)")
            session.run("CREATE INDEX IF NOT EXISTS FOR (d:Device) ON (d.device_id)")
            session.run("CREATE INDEX IF NOT EXISTS FOR (i:IP) ON (i.address)")
            session.run(
                "CREATE INDEX IF NOT EXISTS FOR (m:Merchant) ON (m.merchant_id)"
            )
    except Exception as e:
        print(f"WARNING: Could not connect to Neo4j: {e}")
        driver = None

    yield

    if driver:
        driver.close()
        driver = None


app = FastAPI(title="FraudLens Graph Service", version="1.0.0", lifespan=lifespan)


class TransactionRecord(BaseModel):
    transaction_id: str
    user_id: str
    device_id: str
    ip_address: str
    merchant_id: str
    amount: float
    timestamp: str | None = None


class CheckRequest(BaseModel):
    user_id: str


class RingMember(BaseModel):
    user_id: str
    shared_attribute: str
    shared_value: str
    transaction_count: int


class CheckResponse(BaseModel):
    user_id: str
    ring_detected: bool
    risk_score: float
    ring_members: list[RingMember]
    details: str


@app.post("/record")
async def record_transaction(txn: TransactionRecord):
    """Record a transaction as edges between User, Device, IP, Merchant nodes."""
    if not driver:
        raise HTTPException(status_code=503, detail="Neo4j not connected")

    query = """
    MERGE (u:User {user_id: $user_id})
    MERGE (d:Device {device_id: $device_id})
    MERGE (i:IP {address: $ip_address})
    MERGE (m:Merchant {merchant_id: $merchant_id})

    MERGE (u)-[ud:USES_DEVICE]->(d)
    ON CREATE SET ud.first_seen = $timestamp
    SET ud.last_seen = $timestamp,
        ud.count = COALESCE(ud.count, 0) + 1

    MERGE (u)-[ui:USES_IP]->(i)
    ON CREATE SET ui.first_seen = $timestamp
    SET ui.last_seen = $timestamp,
        ui.count = COALESCE(ui.count, 0) + 1

    MERGE (u)-[um:TRANSACTS_WITH]->(m)
    ON CREATE SET um.first_seen = $timestamp
    SET um.last_seen = $timestamp,
        um.count = COALESCE(um.count, 0) + 1,
        um.total_amount = COALESCE(um.total_amount, 0) + $amount

    CREATE (t:Transaction {
        transaction_id: $transaction_id,
        amount: $amount,
        timestamp: $timestamp
    })
    MERGE (u)-[:MADE]->(t)
    """

    try:
        with driver.session() as session:
            session.run(
                query,
                user_id=txn.user_id,
                device_id=txn.device_id,
                ip_address=txn.ip_address,
                merchant_id=txn.merchant_id,
                amount=txn.amount,
                timestamp=txn.timestamp or "",
                transaction_id=txn.transaction_id,
            )
        return {"status": "recorded", "transaction_id": txn.transaction_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to record: {str(e)}")


@app.post("/check", response_model=CheckResponse)
async def check_fraud_ring(request: CheckRequest):
    """Check if a user is part of a potential fraud ring."""
    if not driver:
        raise HTTPException(status_code=503, detail="Neo4j not connected")

    # Find users sharing the same device
    device_query = """
    MATCH (u:User {user_id: $user_id})-[:USES_DEVICE]->(d:Device)<-[:USES_DEVICE]-(other:User)
    WHERE other.user_id <> $user_id
    WITH d, other, SIZE([(other)-[:MADE]->(t:Transaction) | t]) AS txn_count
    RETURN other.user_id AS user_id, 'device' AS shared_type,
           d.device_id AS shared_value, txn_count
    """

    # Find users sharing the same IP
    ip_query = """
    MATCH (u:User {user_id: $user_id})-[:USES_IP]->(i:IP)<-[:USES_IP]-(other:User)
    WHERE other.user_id <> $user_id
    WITH i, other, SIZE([(other)-[:MADE]->(t:Transaction) | t]) AS txn_count
    RETURN other.user_id AS user_id, 'ip_address' AS shared_type,
           i.address AS shared_value, txn_count
    """

    try:
        ring_members: list[RingMember] = []
        total_shared_users = set()

        with driver.session() as session:
            # Check device sharing
            result = session.run(device_query, user_id=request.user_id)
            for record in result:
                member = RingMember(
                    user_id=record["user_id"],
                    shared_attribute="device",
                    shared_value=record["shared_value"],
                    transaction_count=record["txn_count"],
                )
                ring_members.append(member)
                total_shared_users.add(record["user_id"])

            # Check IP sharing
            result = session.run(ip_query, user_id=request.user_id)
            for record in result:
                member = RingMember(
                    user_id=record["user_id"],
                    shared_attribute="ip_address",
                    shared_value=record["shared_value"],
                    transaction_count=record["txn_count"],
                )
                ring_members.append(member)
                total_shared_users.add(record["user_id"])

        # Determine ring risk
        num_shared = len(total_shared_users)
        high_volume_members = [m for m in ring_members if m.transaction_count >= 3]

        # Ring detection: 3+ users sharing device/IP with high transaction volume
        ring_detected = num_shared >= 2 and len(high_volume_members) >= 2
        # (2 other users + the queried user = 3+ total)

        # Calculate risk score (0-1)
        if num_shared == 0:
            risk_score = 0.0
        else:
            # Base risk from number of shared users
            sharing_risk = min(num_shared / 5.0, 1.0)
            # Volume risk from high-activity members
            volume_risk = min(len(high_volume_members) / 3.0, 1.0)
            risk_score = round(0.4 * sharing_risk + 0.6 * volume_risk, 4)

        if ring_detected:
            details = (
                f"Potential fraud ring: {num_shared + 1} users share device/IP. "
                f"{len(high_volume_members)} members have high transaction volume."
            )
        elif num_shared > 0:
            details = (
                f"{num_shared} other user(s) share device/IP, "
                f"but activity is below ring threshold."
            )
        else:
            details = "No shared devices or IPs detected."

        return CheckResponse(
            user_id=request.user_id,
            ring_detected=ring_detected,
            risk_score=risk_score,
            ring_members=ring_members,
            details=details,
        )
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Ring check failed: {str(e)}"
        )


@app.get("/health")
async def health():
    """Health check endpoint."""
    neo4j_connected = False
    if driver:
        try:
            driver.verify_connectivity()
            neo4j_connected = True
        except Exception:
            pass

    return {
        "status": "healthy" if neo4j_connected else "degraded",
        "neo4j_connected": neo4j_connected,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=5001)
