package com.fetch.app

import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.recaptcha.RecaptchaAppCheckProviderFactory

/**
 * Release builds use reCAPTCHA for App Check: it works for sideloaded APKs (judges install from GitHub
 * Releases), where Play Integrity can't vouch for an app that didn't come from Google Play.
 * The site key is public, like the web one.
 */
private const val RECAPTCHA_ANDROID_SITE_KEY = "6Leh3zkuAAAAAPSVWd9f7nCHIQWnnPlNfQleOLNh"

fun installAppCheck() {
    Firebase.appCheck.installAppCheckProviderFactory(RecaptchaAppCheckProviderFactory.getInstance(RECAPTCHA_ANDROID_SITE_KEY))
}
