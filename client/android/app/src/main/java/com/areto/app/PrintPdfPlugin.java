package com.areto.app;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintJob;
import android.print.PrintManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

// Renders the given HTML in an offscreen WebView and hands it to Android's
// native print pipeline, so "download as PDF" goes through the system's own
// "Save as PDF" printer — the same one every app uses — instead of faking a
// download with a text share. Handles RTL Hebrew correctly because it's the
// real Chromium engine doing the layout, not a hand-rolled PDF writer.
//
// A fully silent, dialog-free export (rendering the page into a PdfDocument
// by hand and writing straight to Downloads) was tried and reverted: on this
// device's WebView build, capturing the WebView's pixels via draw(Canvas)
// either produced a blank page or corrupted GPU-texture garbage depending on
// hardware/software layer timing, with no reliable fix found. PrintManager
// delegates the actual rendering to Android's own tested print pipeline
// instead of hand-capturing pixels, so it doesn't hit that failure mode —
// the tradeoff is the user taps "Save as PDF" in the system dialog rather
// than the file appearing with zero taps.
//
// Why the WebView is kept in a list (Android's "Printing HTML documents" guide
// says the same): a WebView that only a local variable points at can be
// garbage-collected between "page finished" and the moment the print service
// finishes asking it for pages — the preview/PDF then comes out empty. Each
// call keeps its WebView in `active` until the system calls the adapter's
// onFinish() (the print dialog was closed, with or without a saved file) or
// until the call failed, and only then lets go of it.
@CapacitorPlugin(name = "PrintPdf")
public class PrintPdfPlugin extends Plugin {

    // The page should be laid out well within this; past it the call is rejected
    // instead of leaving the user waiting for a dialog that will never open.
    private static final long LOAD_TIMEOUT_MS = 20000;

    // 1 mil = 1/1000 inch. 400 mils is about 10 mm on every side.
    private static final int MARGIN_MILS = 400;

    private final List<PrintJobHolder> active = new ArrayList<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    // One print request: its WebView plus the "already answered" flags that make
    // the call resolve/reject exactly once however many callbacks fire.
    private class PrintJobHolder {
        final PluginCall call;
        final String jobName;
        WebView webView;
        boolean started;   // a print job was requested (guards a second onPageFinished)
        boolean answered;  // the JS call was resolved or rejected
        boolean released;
        final Runnable timeout = () -> fail("Timed out while preparing the document");

        PrintJobHolder(PluginCall call, String jobName) {
            this.call = call;
            this.jobName = jobName;
        }

        void succeed() {
            if (answered) return;
            answered = true;
            mainHandler.removeCallbacks(timeout);
            JSObject ret = new JSObject();
            ret.put("value", true);
            call.resolve(ret);
        }

        void fail(String message) {
            if (!answered) {
                answered = true;
                call.reject(message);
            }
            mainHandler.removeCallbacks(timeout);
            // Nothing was handed to the print service when it failed before print(),
            // so the WebView can go now. (After print() the adapter's onFinish owns that.)
            if (!started) release();
        }

        void release() {
            if (released) return;
            released = true;
            mainHandler.removeCallbacks(timeout);
            active.remove(this);
            final WebView view = webView;
            webView = null;
            if (view != null) {
                try {
                    view.stopLoading();
                    view.destroy();
                } catch (Exception ignored) {
                    // already torn down
                }
            }
        }
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = call.getString("html");
        if (html == null || html.isEmpty()) {
            call.reject("Missing html");
            return;
        }
        final String jobName = call.getString("jobName", "Areto");

        getActivity().runOnUiThread(() -> {
            final PrintJobHolder job = new PrintJobHolder(call, jobName);
            try {
                job.webView = new WebView(getContext());
                active.add(job);
                job.webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (job.started || job.answered || job.released) return; // a second callback
                        startPrint(job, view);
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            job.fail("Could not load the document");
                        }
                    }
                });
                mainHandler.postDelayed(job.timeout, LOAD_TIMEOUT_MS);
                job.webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                job.fail("Could not start printing: " + e.getMessage());
            }
        });
    }

    // Runs on the UI thread once the page is laid out.
    private void startPrint(final PrintJobHolder job, WebView view) {
        try {
            PrintManager printManager = (PrintManager) getContext().getSystemService(Context.PRINT_SERVICE);
            if (printManager == null) {
                job.fail("Print service unavailable");
                return;
            }
            final PrintDocumentAdapter inner = view.createPrintDocumentAdapter(job.jobName);
            // Same adapter, but it lets go of the WebView when the system is done with it.
            PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
                @Override
                public void onStart() {
                    inner.onStart();
                }

                @Override
                public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                                     CancellationSignal cancellationSignal, LayoutResultCallback callback,
                                     Bundle extras) {
                    inner.onLayout(oldAttributes, newAttributes, cancellationSignal, callback, extras);
                }

                @Override
                public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                                    CancellationSignal cancellationSignal, WriteResultCallback callback) {
                    inner.onWrite(pages, destination, cancellationSignal, callback);
                }

                @Override
                public void onFinish() {
                    try {
                        inner.onFinish();
                    } finally {
                        job.release();
                    }
                }
            };
            PrintAttributes attributes = new PrintAttributes.Builder()
                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                .setMinMargins(new PrintAttributes.Margins(MARGIN_MILS, MARGIN_MILS, MARGIN_MILS, MARGIN_MILS))
                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                .build();
            job.started = true;
            PrintJob printJob = printManager.print(job.jobName, adapter, attributes);
            if (printJob == null) {
                job.started = false;
                job.fail("The print job could not be created");
                return;
            }
            job.succeed();
        } catch (Exception e) {
            job.started = false;
            job.fail("Printing failed: " + e.getMessage());
        }
    }
}
