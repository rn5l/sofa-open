package us.ludewig.sofaopen.tv

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException

/**
 * Minimal read-only ContentProvider that exposes only the downloaded TV update APK
 * to Android's package installer without adding an AndroidX dependency.
 */
class UpdateApkProvider : ContentProvider() {

    override fun onCreate(): Boolean = true

    override fun getType(uri: Uri): String? =
        if (uri.lastPathSegment == APK_FILE_NAME) {
            "application/vnd.android.package-archive"
        } else {
            null
        }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (mode != "r" || uri.lastPathSegment != APK_FILE_NAME) {
            throw FileNotFoundException("Unsupported update URI: $uri")
        }
        val ctx = context ?: throw FileNotFoundException("Missing provider context")
        val file = apkFile(ctx)
        if (!file.isFile) {
            throw FileNotFoundException("Update APK not found")
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?,
    ): Cursor? = null

    override fun insert(uri: Uri, values: ContentValues?): Uri? =
        throw UnsupportedOperationException("Read-only provider")

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int =
        throw UnsupportedOperationException("Read-only provider")

    override fun update(
        uri: Uri,
        values: ContentValues?,
        selection: String?,
        selectionArgs: Array<out String>?,
    ): Int = throw UnsupportedOperationException("Read-only provider")

    companion object {
        const val APK_FILE_NAME = "sofa-open-tv.apk"

        fun apkFile(context: Context): File =
            File(File(context.cacheDir, "updates"), APK_FILE_NAME)

        fun contentUri(context: Context): Uri =
            Uri.parse("content://${context.packageName}.updates/$APK_FILE_NAME")
    }
}
