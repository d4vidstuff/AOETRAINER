// Evita una ventana de consola extra en Windows en modo release. No quitar.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    aoetrainer_lib::run();
}
