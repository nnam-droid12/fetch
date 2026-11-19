package com.fetch.app

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.initialize

class FetchApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Firebase.initialize(context = this)
        // Debug builds: debug provider (token printed to logcat). Release: Play Integrity.
        installAppCheck()
    }
}
