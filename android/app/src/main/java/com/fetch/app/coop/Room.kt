package com.fetch.app.coop

import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.firestore
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

/** Same document shape as web/src/coop/room.ts; firestore.rules enforces access. */
data class Device(val platform: String, val onDevice: Boolean, val label: String)

data class Room(
    val code: String,
    val host: String,
    val guest: String?,
    val status: String,
    val language: String,
    val missionId: String,
    val step: Int,
    val phase: String,
    val devices: Map<String, Device>,
) {
    /** Host gives the order on even steps, guest on odd ones. */
    val handler: String get() = if (step % 2 == 0) host else (guest ?: host)
}

private const val ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
fun newCode(rand: () -> Double = Math::random): String = (1..5).map { ALPHABET[(rand() * ALPHABET.length).toInt()] }.joinToString("")

object Rooms {
    private val db get() = Firebase.firestore
    private fun ref(code: String) = db.collection("rooms").document(code)

    suspend fun me(): String = Firebase.auth.currentUser?.uid ?: Firebase.auth.signInAnonymously().await().user!!.uid

    private fun Device.toMap() = mapOf("platform" to platform, "onDevice" to onDevice, "label" to label)

    suspend fun create(language: String, missionId: String, device: Device): String {
        val uid = me()
        repeat(5) {
            val code = newCode()
            if (runCatching { ref(code).get().await().exists() }.getOrDefault(false)) return@repeat
            ref(code).set(
                mapOf(
                    "host" to uid, "guest" to null, "status" to "lobby", "language" to language, "missionId" to missionId,
                    "step" to 0, "phase" to "brief", "devices" to mapOf(uid to device.toMap()),
                    "createdAt" to FieldValue.serverTimestamp(), "updatedAt" to FieldValue.serverTimestamp(),
                ),
            ).await()
            return code
        }
        error("Couldn't find a free room code; try again.")
    }

    suspend fun join(code: String, device: Device) {
        val uid = me()
        val snap = runCatching { ref(code).get().await() }.getOrNull()
        if (snap == null || !snap.exists()) error("No room with that code. Check the letters with your partner.")
        if (snap.getString("host") == uid || snap.getString("guest") == uid) return
        if (snap.getString("guest") != null) error("That room already has two players.")
        ref(code).update(mapOf("guest" to uid, "devices.$uid" to device.toMap(), "updatedAt" to FieldValue.serverTimestamp())).await()
    }

    @Suppress("UNCHECKED_CAST")
    fun watch(code: String): Flow<Room?> = callbackFlow {
        val reg = ref(code).addSnapshotListener { s, _ ->
            if (s == null || !s.exists()) {
                trySend(null)
                return@addSnapshotListener
            }
            val devices = (s.get("devices") as? Map<String, Map<String, Any?>>).orEmpty().mapValues { (_, d) ->
                Device(d["platform"] as? String ?: "?", d["onDevice"] as? Boolean ?: false, d["label"] as? String ?: "?")
            }
            trySend(
                Room(
                    code, s.getString("host") ?: "", s.getString("guest"), s.getString("status") ?: "lobby",
                    s.getString("language") ?: "es", s.getString("missionId") ?: "", (s.getLong("step") ?: 0).toInt(),
                    s.getString("phase") ?: "brief", devices,
                ),
            )
        }
        awaitClose { reg.remove() }
    }

    suspend fun markSaid(code: String, heard: String) {
        ref(code).update(mapOf("phase" to "said", "heard" to heard.take(300), "updatedAt" to FieldValue.serverTimestamp())).await()
    }

    /** Advance exactly once even if both devices race. */
    suspend fun markDone(code: String, step: Int, lastStep: Int) {
        db.runTransaction { tx ->
            val s = tx.get(ref(code))
            if ((s.getLong("step") ?: -1).toInt() != step) return@runTransaction
            if (step >= lastStep) tx.update(ref(code), mapOf("status" to "done", "phase" to "done", "updatedAt" to FieldValue.serverTimestamp()))
            else tx.update(ref(code), mapOf("step" to step + 1, "phase" to "brief", "heard" to FieldValue.delete(), "updatedAt" to FieldValue.serverTimestamp()))
        }.await()
    }

    suspend fun start(code: String, missionId: String, language: String) {
        ref(code).update(mapOf("status" to "playing", "missionId" to missionId, "language" to language, "step" to 0, "phase" to "brief", "updatedAt" to FieldValue.serverTimestamp())).await()
    }
}
