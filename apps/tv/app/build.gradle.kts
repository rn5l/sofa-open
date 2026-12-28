import java.util.Properties

plugins {
    id("com.android.application")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
val hasReleaseKeystore = keystorePropertiesFile.isFile
if (hasReleaseKeystore) {
    keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }
}
val allowUnsignedRelease = (findProperty("allowUnsignedRelease") as? String)?.toBoolean() == true

val tvUrl = (findProperty("sofaOpenTvUrl") as? String)?.takeIf { it.isNotBlank() }
    ?: "https://sofaopen.ludewig.us/?tvapp=1"
val tvUpdateUrl = (findProperty("sofaOpenTvUpdateUrl") as? String)?.takeIf { it.isNotBlank() }
    ?: "https://github.com/rn5l/sofa-open/releases/download/tv-latest/tv-latest.json"
val tvVersionCode = (findProperty("tvVersionCode") as? String)?.toIntOrNull() ?: 1
val tvVersionName = (findProperty("tvVersionName") as? String)?.takeIf { it.isNotBlank() } ?: "0.1.0"

android {
    namespace = "us.ludewig.sofaopen.tv"
    compileSdk = 36

    defaultConfig {
        applicationId = "us.ludewig.sofaopen.tv"
        minSdk = 24
        targetSdk = 35
        versionCode = tvVersionCode
        versionName = tvVersionName
        resValue("string", "sofa_open_tv_url", tvUrl)
        resValue("string", "sofa_open_tv_update_url", tvUpdateUrl)
    }

    buildFeatures {
        resValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                val storeFilePath = keystoreProperties.getProperty("storeFile")
                    ?: throw GradleException("Missing 'storeFile' in apps/tv/key.properties.")
                storeFile = rootProject.file(storeFilePath)
                storePassword = keystoreProperties.getProperty("storePassword")
                    ?: throw GradleException("Missing 'storePassword' in apps/tv/key.properties.")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                    ?: throw GradleException("Missing 'keyAlias' in apps/tv/key.properties.")
                keyPassword = keystoreProperties.getProperty("keyPassword")
                    ?: throw GradleException("Missing 'keyPassword' in apps/tv/key.properties.")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            } else if (!allowUnsignedRelease) {
                val isReleaseTask = gradle.startParameter.taskNames.any {
                    it.contains("Release", ignoreCase = true)
                }
                if (isReleaseTask) {
                    throw GradleException(
                        "Release signing is not configured. Provide apps/tv/key.properties " +
                            "or pass -PallowUnsignedRelease=true for unsigned inspection.",
                    )
                }
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}
