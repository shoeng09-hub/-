package com.novelcraft.writer;

import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.Toast;
import java.util.List;
import com.example.liquidglass.LiquidGlassButton;
import com.example.liquidglass.LiquidGlassChip;
import com.novelcraft.writer.NovelService.NovelCallback;

public class CreationPageFragment extends androidx.fragment.app.Fragment {

    private EditText etTitle, etHeroName, etMainContent, etContextSummary,
            etStyle, etTotalChapters, etChapterTitle;
    private LiquidGlassChip cbUseSummary;
    private Spinner spinnerGenre;
    private com.example.liquidglass.LiquidGlassSlider sliderChapterLen;
    private LiquidGlassButton btnGenSummary, btnSaveSettings;

    private NovelService service;
    private SharedPreferences editorPrefs;

    private static final int REQUEST_GEN_SUMMARY = 1001;

    @Override
    public View onCreateView(android.view.LayoutInflater inflater, android.view.ViewGroup container,
                             Bundle savedInstanceState) {
        return inflater.inflate(R.layout.page_creation, container, false);
    }

    @Override
    public void onViewCreated(View view, Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        ThemeManager.apply(requireActivity());
        service = new NovelService(requireContext());
        editorPrefs = requireContext().getSharedPreferences("editor_prefs", android.content.Context.MODE_PRIVATE);

        bindViews();
        PagerTouchGuard.keepHorizontal(etTitle, etHeroName, etMainContent, etContextSummary,
                etStyle, etTotalChapters, etChapterTitle, sliderChapterLen);
        setupSpinners();
        restoreSettings();
        setupActions();
        view.post(() -> {
            if (isAdded() && getView() != null) {
                ThemeManager.apply(requireActivity());
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getView() != null) restoreSettings();
    }

    private void bindViews() {
        etTitle = getView().findViewById(R.id.etTitle);
        etHeroName = getView().findViewById(R.id.etHeroName);
        etMainContent = getView().findViewById(R.id.etMainContent);
        etContextSummary = getView().findViewById(R.id.etContextSummary);
        cbUseSummary = getView().findViewById(R.id.cbUseSummary);
        spinnerGenre = getView().findViewById(R.id.spinnerGenre);
        etStyle = getView().findViewById(R.id.etStyle);
        sliderChapterLen = getView().findViewById(R.id.sliderChapterLen);
        etTotalChapters = getView().findViewById(R.id.etTotalChapters);
        etChapterTitle = getView().findViewById(R.id.etChapterTitle);
        btnGenSummary = getView().findViewById(R.id.btnGenSummary);
        btnSaveSettings = getView().findViewById(R.id.btnSaveSettings);
    }

    private void setupSpinners() {
        spinnerGenre.setAdapter(new ArrayAdapter<>(requireContext(), android.R.layout.simple_spinner_item,
                split(getString(R.string.genres))));
    }

    private void restoreSettings() {
        etTitle.setText(editorPrefs.getString("novel_title", ""));
        etHeroName.setText(editorPrefs.getString("heroName", ""));
        etMainContent.setText(editorPrefs.getString("mainContent", ""));
        etContextSummary.setText(editorPrefs.getString("contextSummary", ""));
        cbUseSummary.setChecked(editorPrefs.getBoolean("useSummary", false));
        selectSpinnerValue(spinnerGenre, editorPrefs.getString("genre", ""));
        etStyle.setText(editorPrefs.getString("style", ""));
        int len = editorPrefs.getInt("chapterLength", -1);
        if (len > 0) sliderChapterLen.setValue(len);
        int tot = editorPrefs.getInt("totalChapters", 0);
        if (tot > 0) etTotalChapters.setText(String.valueOf(tot));
        etChapterTitle.setText(editorPrefs.getString("chapterTitle", ""));
    }

    private void saveSettings() {
        SharedPreferences.Editor edit = editorPrefs.edit();
        edit.putString("novel_title", etTitle.getText().toString().trim());
        edit.putString("heroName", etHeroName.getText().toString().trim());
        edit.putString("mainContent", etMainContent.getText().toString().trim());
        edit.putString("contextSummary", etContextSummary.getText().toString().trim());
        edit.putBoolean("useSummary", cbUseSummary.isChecked());
        edit.putString("genre", selectedGenre());
        edit.putString("style", etStyle.getText().toString().trim());
        edit.putInt("chapterLength", readChapterLength());
        edit.putInt("totalChapters", readTotalChapters());
        edit.putString("chapterTitle", etChapterTitle.getText().toString().trim());
        edit.apply();
    }

    private String selectedGenre() {
        Object g = spinnerGenre.getSelectedItem();
        return g == null ? "" : g.toString();
    }

    private int readChapterLength() {
        return sliderChapterLen.getValue();
    }

    private int readTotalChapters() {
        try {
            int v = Integer.parseInt(etTotalChapters.getText().toString().trim());
            return Math.max(0, v);
        } catch (Exception e) {
            return 0;
        }
    }

    private void selectSpinnerValue(Spinner spinner, String value) {
        if (value == null) return;
        for (int i = 0; i < spinner.getAdapter().getCount(); i++) {
            if (value.equals(spinner.getAdapter().getItem(i))) {
                spinner.setSelection(i);
                return;
            }
        }
    }

    private void setupActions() {
        btnGenSummary.setOnClickListener(v -> { Sound.click(requireContext()); generateSummary(); });
        btnSaveSettings.setOnClickListener(v -> {
            Sound.click(requireContext());
            saveSettings();
            Toast.makeText(requireContext(), R.string.settings_saved, Toast.LENGTH_SHORT).show();
            if (requireActivity() instanceof MainActivity) {
                ((MainActivity) requireActivity()).switchTo(0);
            }
        });

        View home = getView().findViewById(android.R.id.home);
        if (home != null) home.setOnClickListener(v -> {
            if (requireActivity() instanceof MainActivity) ((MainActivity) requireActivity()).switchTo(0);
        });
    }

    private void generateSummary() {
        String content = etMainContent.getText().toString().trim();
        if (content.isEmpty()) {
            Toast.makeText(requireContext(), R.string.summary_empty, Toast.LENGTH_SHORT).show();
            return;
        }
        if (!service.hasValidApiKey()) {
            Toast.makeText(requireContext(), R.string.error_api_key, Toast.LENGTH_SHORT).show();
            return;
        }
        service.summarize(content, new NovelCallback() {
            @Override
            public void onStatus(String status) {
            }

            @Override
            public void onContent(String fullText, boolean done) {
                if (done) {
                    etContextSummary.setText(fullText);
                    cbUseSummary.setChecked(true);
                    Toast.makeText(requireContext(), R.string.summary_done, Toast.LENGTH_SHORT).show();
                }
            }

            @Override
            public void onError(String error) {
                Toast.makeText(requireContext(), error, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private List<String> split(String src) {
        List<String> list = new java.util.ArrayList<>();
        if (src != null) {
            for (String s : src.split("\\|")) {
                if (!s.isEmpty()) list.add(s);
            }
        }
        return list;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (service != null) service.shutdown();
    }
}
