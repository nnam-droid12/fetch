package com.fetch.app

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** Android defaults == remoteconfig.template.json (which web's configDefaults.ts is also tested against). */
class ConfigTest {
    @Test fun defaultsMatchTheTemplate() {
        val params = Json.parseToJsonElement(File("../../remoteconfig.template.json").readText()).jsonObject["parameters"]!!.jsonObject
        val fromTemplate = params.mapValues { (_, p) ->
            val o = p.jsonObject
            val v = o["defaultValue"]!!.jsonObject["value"]!!.jsonPrimitive.content
            when (o["valueType"]!!.jsonPrimitive.content) {
                "NUMBER" -> if (v.contains('.')) v.toDouble() else v.toLong()
                "BOOLEAN" -> v == "true"
                else -> v
            }
        }
        assertEquals(fromTemplate, Config.DEFAULTS)
    }
}
