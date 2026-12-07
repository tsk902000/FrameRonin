// SpriteBook addition to SkelForm 0.9.1, distributed under GPL-3.0.
// Package the exact PNGs produced by encode_spritesheets and its rendered frame counts.
use crate::shared::{Armature, Ui};
use std::collections::HashSet;
use std::io::{Cursor, Write};
use wasm_bindgen::prelude::*;
use zip::{write::SimpleFileOptions, ZipWriter};

#[wasm_bindgen]
extern "C" {
    fn frameRoninBakedProject(data: &[u8]);
}

fn add(
    zip: &mut ZipWriter<Cursor<Vec<u8>>>,
    path: &str,
    bytes: &[u8],
) -> zip::result::ZipResult<()> {
    zip.start_file(
        path,
        SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored),
    )?;
    zip.write_all(bytes)?;
    Ok(())
}

pub fn remember(sheets: &[Vec<u8>], rig: &Armature, ui: &Ui) {
    match project(sheets, rig, ui) {
        Ok(bytes) => frameRoninBakedProject(&bytes),
        Err(_) => frameRoninBakedProject(&[]),
    }
}

fn project(sheets: &[Vec<u8>], rig: &Armature, ui: &Ui) -> zip::result::ZipResult<Vec<u8>> {
    const MAX_FRAMES: usize = 32_768;
    const MAX_BYTES: usize = 128 * 1024 * 1024;
    if rig.animations.len() != ui.exporting_anims.len()
        || ui.anim_cycles <= 0
        || ui.sprites_per_row <= 0
    {
        return Ok(Vec::new());
    }
    let selected: Vec<_> = rig
        .animations
        .iter()
        .zip(&ui.exporting_anims)
        .filter_map(|(animation, &enabled)| enabled.then_some(animation))
        .collect();
    if selected.is_empty()
        || selected.len() != sheets.len()
        || selected.len() != ui.rendered_spritesheets.len()
    {
        return Ok(Vec::new());
    }
    let width = ui.sprite_size.x as u32;
    let height = ui.sprite_size.y as u32;
    if width == 0 || height == 0 {
        return Ok(Vec::new());
    }
    let columns = ui.sprites_per_row as u32;
    let cycles = if ui.export_only_keyframes {
        ui.anim_cycles as usize
    } else {
        1
    };
    let mut remaining_frames = MAX_FRAMES;
    let mut remaining_bytes = MAX_BYTES;
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let mut textures = String::new();
    let mut regions = String::new();
    let mut animations = Vec::new();
    let mut used_names = HashSet::new();
    let mut frame_id = 0;
    let mut first = String::new();
    let mut names = Vec::new();
    for (sheet_index, ((animation, sheet), captured)) in selected
        .iter()
        .zip(sheets)
        .zip(&ui.rendered_spritesheets)
        .enumerate()
    {
        // Full-frame export already includes every cycle. Sparse export renders each
        // distinct source key once, so repeat references to those same atlas textures.
        let count = captured.len();
        if count == 0
            || count > remaining_frames / cycles
            || sheet.is_empty()
            || sheet.len() > remaining_bytes
            || animation.fps <= 0
        {
            return Ok(Vec::new());
        }
        remaining_frames -= count * cycles;
        remaining_bytes -= sheet.len();
        let mut durations = vec![1; count];
        if ui.export_only_keyframes {
            let mut keys: Vec<i32> = animation
                .keyframes
                .iter()
                .map(|key| key.frame)
                .filter(|&frame| frame >= 0)
                .collect();
            keys.sort_unstable();
            keys.dedup();
            if keys.len() != count {
                return Ok(Vec::new());
            }
            for (index, consecutive) in keys.windows(2).enumerate() {
                let start = if index == 0 { 0 } else { consecutive[0] };
                durations[index] = consecutive[1] - start;
            }
            if count == 1 {
                let Some(end) = keys[0].checked_add(1) else {
                    return Ok(Vec::new());
                };
                durations[0] = end;
            }
        }
        let file = format!("sheet_{sheet_index}.png");
        add(&mut zip, &file, sheet)?;
        textures.push_str(&format!(
            "[ext_resource type=\"Texture2D\" path=\"res://{file}\" id=\"Sheet{sheet_index}\"]\n"
        ));
        let mut cycle = Vec::new();
        for (index, duration) in durations.iter().enumerate() {
            let col = index as u32 % columns;
            let row = index as u32 / columns;
            let (Some(x), Some(y)) = (col.checked_mul(width), row.checked_mul(height)) else {
                return Ok(Vec::new());
            };
            regions.push_str(&format!("\n[sub_resource type=\"AtlasTexture\" id=\"F{frame_id}\"]\natlas = ExtResource(\"Sheet{sheet_index}\")\nregion = Rect2({x}, {y}, {width}, {height})\nfilter_clip = true\n"));
            cycle.push(format!(
                "{{\"duration\": {duration}.0, \"texture\": SubResource(\"F{frame_id}\")}}"
            ));
            frame_id += 1;
        }
        let frames = std::iter::repeat_n(cycle.join(", "), cycles)
            .collect::<Vec<_>>()
            .join(", ");
        let base = if animation.name.trim().is_empty() {
            "Animation"
        } else {
            &animation.name
        };
        let mut name = base.to_string();
        let mut suffix = 2;
        while !used_names.insert(name.clone()) {
            name = format!("{base} ({suffix})");
            suffix += 1;
        }
        let quoted = serde_json::to_string(&name).unwrap();
        if first.is_empty() {
            first = quoted.clone();
        }
        names.push(quoted.clone());
        animations.push(format!(
            "{{\"name\": &{quoted}, \"speed\": {}.0, \"loop\": true, \"frames\": [{}]}}",
            animation.fps, frames
        ));
    }
    if animations.is_empty() {
        return Ok(vec![]);
    }
    let resource = format!("[gd_resource type=\"SpriteFrames\" format=3]\n\n{textures}{regions}\n[resource]\nanimations = [{}]\n", animations.join(",\n"));
    add(&mut zip, "baked.tres", resource.as_bytes())?;
    let scale = (400.0_f64 / width as f64)
        .min(220.0 / height as f64)
        .min(4.0);
    let scene = format!("[gd_scene format=3]\n\n[ext_resource type=\"SpriteFrames\" path=\"res://baked.tres\" id=\"1\"]\n[ext_resource type=\"Script\" path=\"res://preview.gd\" id=\"2\"]\n\n[node name=\"Preview\" type=\"Node2D\"]\nscript = ExtResource(\"2\")\n\n[node name=\"Character\" type=\"AnimatedSprite2D\" parent=\".\"]\nposition = Vector2(240,175)\nscale = Vector2({scale},{scale})\ntexture_filter = 1\nsprite_frames = ExtResource(\"1\")\nanimation = &{first}\nautoplay = {first}\n\n[node name=\"Animations\" type=\"OptionButton\" parent=\".\"]\noffset_left = 12\noffset_top = 12\n");
    add(&mut zip, "preview.tscn", scene.as_bytes())?;
    let picker = format!("extends Node2D\n\nfunc _ready() -> void:\n    for label in [{}]:\n        $Animations.add_item(label)\n    $Animations.item_selected.connect(func(index: int): $Character.play($Animations.get_item_text(index)))\n", names.join(", "));
    add(&mut zip, "preview.gd", picker.as_bytes())?;
    add(&mut zip, "project.godot", b"config_version=5\n\n[application]\nconfig/name=\"SkelForm baked animations\"\nrun/main_scene=\"res://preview.tscn\"\n[display]\nwindow/size/viewport_width=480\nwindow/size/viewport_height=320\n[rendering]\nrenderer/rendering_method=\"gl_compatibility\"\n")?;
    Ok(zip.finish()?.into_inner())
}
